mod backup;
mod db;
mod delta_update;
mod dynamo;
mod logging;
mod loopback;
mod mongo;
mod mssql;
mod redact;
mod workspace_fs;

use db::{
    apply_row_mutations, begin_transaction as begin_transaction_db,
    cancel_query as cancel_query_db, commit_transaction as commit_transaction_db,
    connect_database as connect_database_db, count_table_rows,
    disconnect_database as disconnect_database_db,
    fetch_database_objects as fetch_database_objects_db, fetch_schema as fetch_schema_db,
    fetch_table_rows, fetch_table_structure as fetch_table_structure_db,
    rollback_transaction as rollback_transaction_db, run_query,
    transaction_state as transaction_state_db, ConnectCatalog, ConnectionConfig, DatabaseObject,
    ObjectKind, QueryOutcome, RowMutation, Sort, TableRows, TableSchema, TableStructure,
    DEFAULT_ROW_LIMIT,
};
use dynamo::DynamoConfig;
use mongo::MongoConfig;
use mssql::MssqlConfig;

// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
#[tauri::command]
fn greet(name: &str) -> String {
    log::debug!("db: greet");
    format!("Hello, {}! Greetings from Tauri.", name)
}

// Reads the `engine` tag off a raw config so connect can route a `mongodb` config to the Mongo
// module and any SQL config to `db.rs`. The full config is deserialized by whichever path owns it
// (`ConnectionConfig` is the SQL serde-tagged enum; `MongoConfig` is the Mongo shape).
fn config_engine(config: &serde_json::Value) -> Option<&str> {
    config.get("engine").and_then(serde_json::Value::as_str)
}

// Opens + holds a connection for this id and returns the catalog (SQL tables or Mongo
// collections). The only command that takes `config`; the rest address the held connection by id
// and dispatch on which registry holds it. Takes a raw JSON value so the `mongodb` engine - which
// is not part of the SQL `ConnectionConfig` enum - can be routed before typed deserialization.
#[tauri::command]
async fn connect_database(
    connection_id: String,
    config: serde_json::Value,
) -> Result<ConnectCatalog, String> {
    let engine = config_engine(&config).unwrap_or("?").to_string();
    let started = std::time::Instant::now();
    // A deserialize failure folds into `result` (not an early `?`) so it is logged like any other
    // connect failure, per AC-002.
    let result = if engine == "mongodb" {
        match serde_json::from_value::<MongoConfig>(config) {
            Ok(mongo_config) => mongo::connect(connection_id.clone(), mongo_config).await,
            Err(error) => Err(error.to_string()),
        }
    } else if engine == "sqlserver" {
        match serde_json::from_value::<MssqlConfig>(config) {
            Ok(mssql_config) => mssql::connect(connection_id.clone(), mssql_config).await,
            Err(error) => Err(error.to_string()),
        }
    } else if engine == "dynamodb" {
        match serde_json::from_value::<DynamoConfig>(config) {
            Ok(dynamo_config) => dynamo::connect(connection_id.clone(), dynamo_config).await,
            Err(error) => Err(error.to_string()),
        }
    } else {
        match serde_json::from_value::<ConnectionConfig>(config) {
            Ok(sql_config) => connect_database_db(connection_id.clone(), sql_config).await,
            Err(error) => Err(error.to_string()),
        }
    };
    let ms = started.elapsed().as_millis();
    match &result {
        Ok(catalog) => log::info!(
            "{}",
            logging::format_connect_ok(&connection_id, &engine, catalog.tables.len(), ms)
        ),
        Err(error) if !logging::is_cancel_sentinel(error) => log::error!(
            "{}",
            logging::format_connect_err(&connection_id, &engine, ms, error)
        ),
        Err(_) => {}
    }
    result
}

#[tauri::command]
async fn disconnect_database(connection_id: String) {
    log::info!("{}", logging::format_disconnect(&connection_id));
    if mongo::is_connected(&connection_id) {
        mongo::disconnect(connection_id).await;
        return;
    }
    if dynamo::is_connected(&connection_id) {
        dynamo::disconnect(connection_id).await;
        return;
    }
    if mssql::is_connected(&connection_id) {
        mssql::disconnect(connection_id).await;
        return;
    }
    disconnect_database_db(connection_id).await
}

#[tauri::command]
async fn fetch_table(
    connection_id: String,
    schema: Option<String>,
    table: String,
    limit: Option<u32>,
    offset: Option<u32>,
    filter: Option<String>,
    sort: Option<Sort>,
    next_token: Option<String>,
) -> Result<TableRows, String> {
    let fields = format!(
        "connection_id={connection_id} table={}",
        qualified_table(&schema, &table)
    );
    let started = std::time::Instant::now();
    let result = if mongo::is_connected(&connection_id) {
        mongo::fetch_documents(
            connection_id,
            table,
            limit.unwrap_or(DEFAULT_ROW_LIMIT),
            offset.unwrap_or(0),
            filter,
            sort,
        )
        .await
    } else if dynamo::is_connected(&connection_id) {
        // DynamoDB pages by an opaque token, not offset, and has no server-side sort - so `offset`
        // and `sort` are ignored here; the FE threads `nextToken` from the previous page instead.
        dynamo::fetch_table_rows(
            connection_id,
            table,
            limit.unwrap_or(DEFAULT_ROW_LIMIT),
            next_token,
            filter,
        )
        .await
        .map(|(rows, _token)| rows)
    } else if mssql::is_connected(&connection_id) {
        mssql::fetch_table_rows(
            connection_id,
            schema,
            table,
            limit.unwrap_or(DEFAULT_ROW_LIMIT),
            offset.unwrap_or(0),
            filter,
            sort,
        )
        .await
    } else {
        fetch_table_rows(
            connection_id,
            schema,
            table,
            limit.unwrap_or(DEFAULT_ROW_LIMIT),
            offset.unwrap_or(0),
            filter,
            sort,
        )
        .await
    };
    log_db_outcome(
        log::Level::Debug,
        "fetch_table",
        &fields,
        started,
        &result,
        |rows| format!("rows={}", rows.rows.len()),
    );
    result
}

fn qualified_table(schema: &Option<String>, table: &str) -> String {
    match schema {
        Some(schema) => format!("{schema}.{table}"),
        None => table.to_string(),
    }
}

// One file-log line per command call: Ok at `level`, Err at error, the cancel sentinel silent.
fn log_db_outcome<T>(
    level: log::Level,
    command: &str,
    fields: &str,
    started: std::time::Instant,
    result: &Result<T, String>,
    detail: impl Fn(&T) -> String,
) {
    let ms = started.elapsed().as_millis();
    match result {
        Ok(value) => log::log!(
            level,
            "{}",
            logging::format_db_ok(command, fields, &detail(value), ms)
        ),
        Err(error) if !logging::is_cancel_sentinel(error) => {
            log::error!("{}", logging::format_db_err(command, fields, ms, error))
        }
        Err(_) => {}
    }
}

#[tauri::command]
async fn count_table(
    connection_id: String,
    schema: Option<String>,
    table: String,
    filter: Option<String>,
) -> Result<i64, String> {
    let fields = format!(
        "connection_id={connection_id} table={}",
        qualified_table(&schema, &table)
    );
    let started = std::time::Instant::now();
    let result = if mongo::is_connected(&connection_id) {
        mongo::count_documents(connection_id, table, filter).await
    } else if dynamo::is_connected(&connection_id) {
        // Approximate DescribeTable.ItemCount (fast/free); filter is ignored (an exact filtered
        // count would be a full table scan).
        dynamo::count_table_rows(connection_id, table).await
    } else if mssql::is_connected(&connection_id) {
        mssql::count_table_rows(connection_id, schema, table, filter).await
    } else {
        count_table_rows(connection_id, schema, table, filter).await
    };
    log_db_outcome(
        log::Level::Info,
        "count_table",
        &fields,
        started,
        &result,
        |count| format!("count={count}"),
    );
    result
}

#[tauri::command]
async fn apply_mutations(
    connection_id: String,
    schema: Option<String>,
    table: String,
    mutations: Vec<RowMutation>,
) -> Result<u64, String> {
    let qualified = qualified_table(&schema, &table);
    let started = std::time::Instant::now();
    let result = if mongo::is_connected(&connection_id) {
        mongo::apply_mutations(connection_id.clone(), table, mutations).await
    } else if dynamo::is_connected(&connection_id) {
        dynamo::apply_mutations(connection_id.clone(), table, mutations).await
    } else if mssql::is_connected(&connection_id) {
        mssql::apply_mutations(connection_id.clone(), schema, table, mutations).await
    } else {
        apply_row_mutations(connection_id.clone(), schema, table, mutations).await
    };
    let ms = started.elapsed().as_millis();
    match &result {
        Ok(affected) => log::info!(
            "{}",
            logging::format_mutations(&connection_id, &qualified, *affected, ms)
        ),
        Err(error) => log::error!(
            "mutations connection_id={connection_id} table={qualified} failed ({ms}ms): {error}"
        ),
    }
    result
}

// Runs one or more `;`-separated statements on the held connection, returning one outcome per
// statement. Cancellable by `request_id`. SQL only - the Mongo path uses execute_mongo_*.
#[tauri::command]
async fn execute_sql(
    connection_id: String,
    sql: String,
    request_id: String,
) -> Result<Vec<QueryOutcome>, String> {
    let started = std::time::Instant::now();
    let result = if dynamo::is_connected(&connection_id) {
        dynamo::run_query(connection_id.clone(), sql, DEFAULT_ROW_LIMIT, request_id).await
    } else if mssql::is_connected(&connection_id) {
        mssql::run_query(connection_id.clone(), sql, DEFAULT_ROW_LIMIT, request_id).await
    } else {
        run_query(connection_id.clone(), sql, DEFAULT_ROW_LIMIT, request_id).await
    };
    log_query_outcome("sql", &connection_id, started, &result);
    result
}

// One file-log line per query invocation (NOT per `;`-statement - the in-app History tab already
// gives per-statement granularity). A cancelled run logs nothing (neutral). Shared by SQL + Mongo.
fn log_query_outcome(
    kind: &str,
    connection_id: &str,
    started: std::time::Instant,
    result: &Result<Vec<QueryOutcome>, String>,
) {
    let ms = started.elapsed().as_millis();
    match result {
        Ok(outcomes) => {
            let rows = outcomes.iter().map(|outcome| outcome.rows.len()).sum();
            log::info!(
                "{}",
                logging::format_query_ok(kind, connection_id, outcomes.len(), rows, ms)
            )
        }
        Err(error) if !logging::is_cancel_sentinel(error) => log::error!(
            "{}",
            logging::format_query_err(kind, connection_id, ms, error)
        ),
        Err(_) => {}
    }
}

// Runs one or more `;`-separated MongoDB Query-tab commands (`db.<coll>.find({...})` /
// `db.<coll>.aggregate([...])`), returning one outcome per command. Cancellable by `request_id`,
// mirroring `execute_sql`.
#[tauri::command]
async fn execute_mongo(
    connection_id: String,
    command: String,
    request_id: String,
) -> Result<Vec<QueryOutcome>, String> {
    let started = std::time::Instant::now();
    let result = mongo::run_query(
        connection_id.clone(),
        command,
        DEFAULT_ROW_LIMIT,
        request_id,
    )
    .await;
    log_query_outcome("mongo", &connection_id, started, &result);
    result
}

#[tauri::command]
async fn cancel_query(request_id: String) {
    log::info!("db: cancel_query request_id={request_id}");
    cancel_query_db(request_id).await
}

#[tauri::command]
async fn fetch_schema(connection_id: String) -> Result<Vec<TableSchema>, String> {
    let fields = format!("connection_id={connection_id}");
    let started = std::time::Instant::now();
    let result = if mongo::is_connected(&connection_id) {
        mongo::fetch_schema(connection_id).await
    } else if dynamo::is_connected(&connection_id) {
        dynamo::fetch_schema(connection_id).await
    } else if mssql::is_connected(&connection_id) {
        mssql::fetch_schema(connection_id).await
    } else {
        fetch_schema_db(connection_id).await
    };
    log_db_outcome(
        log::Level::Info,
        "fetch_schema",
        &fields,
        started,
        &result,
        |tables| format!("tables={}", tables.len()),
    );
    result
}

// Read-only per-table structure for the schema browser (F6 #14): columns/indexes/FK/constraints for
// SQL engines, indexes-only for MongoDB. Dispatched like every connection-addressed command.
#[tauri::command]
async fn fetch_table_structure(
    connection_id: String,
    schema: Option<String>,
    table: String,
) -> Result<TableStructure, String> {
    let fields = format!(
        "connection_id={connection_id} table={}",
        qualified_table(&schema, &table)
    );
    let started = std::time::Instant::now();
    let result = if mongo::is_connected(&connection_id) {
        mongo::fetch_table_structure(connection_id, table).await
    } else if dynamo::is_connected(&connection_id) {
        dynamo::fetch_table_structure(connection_id, table).await
    } else if mssql::is_connected(&connection_id) {
        mssql::fetch_table_structure(connection_id, schema, table).await
    } else {
        fetch_table_structure_db(connection_id, schema, table).await
    };
    log_db_outcome(
        log::Level::Info,
        "fetch_table_structure",
        &fields,
        started,
        &result,
        |structure| format!("columns={}", structure.columns.len()),
    );
    result
}

// Lists one non-table object kind (procedures/functions/triggers/sequences) with its read-only DDL
// for the database-card object tabs (F14). MongoDB has no such objects, so it returns an empty list;
// SQL engines dispatch to the per-engine query builder (an unsupported kind also yields empty).
#[tauri::command]
async fn fetch_database_objects(
    connection_id: String,
    kind: ObjectKind,
) -> Result<Vec<DatabaseObject>, String> {
    let fields = format!(
        "connection_id={connection_id} kind={}",
        format!("{kind:?}").to_lowercase()
    );
    let started = std::time::Instant::now();
    let result = if mongo::is_connected(&connection_id) || dynamo::is_connected(&connection_id) {
        Ok(Vec::new())
    } else if mssql::is_connected(&connection_id) {
        mssql::fetch_database_objects(connection_id, kind).await
    } else {
        fetch_database_objects_db(connection_id, kind).await
    };
    log_db_outcome(
        log::Level::Info,
        "fetch_database_objects",
        &fields,
        started,
        &result,
        |objects| format!("objects={}", objects.len()),
    );
    result
}

// Manual-commit transaction control (F12), SQL engines only. `begin_transaction` opens a tx on the
// first write (idempotent); `commit`/`rollback` finish it; `transaction_state` reports whether one
// is open (for the Commit/Rollback toolbar). MongoDB has no manual-commit (its NoSQL driver, like
// DBeaver's, offers no such toolbar) so these reject a Mongo connection with a clear error.
#[tauri::command]
async fn begin_transaction(connection_id: String) -> Result<(), String> {
    reject_unsupported_tx("begin", &connection_id)?;
    let started = std::time::Instant::now();
    let result = if mssql::is_connected(&connection_id) {
        mssql::begin_transaction(connection_id.clone()).await
    } else {
        begin_transaction_db(connection_id.clone()).await
    };
    log_transaction("begin", &connection_id, started, &result);
    result
}

#[tauri::command]
async fn commit_transaction(connection_id: String) -> Result<(), String> {
    reject_unsupported_tx("commit", &connection_id)?;
    let started = std::time::Instant::now();
    let result = if mssql::is_connected(&connection_id) {
        mssql::commit_transaction(connection_id.clone()).await
    } else {
        commit_transaction_db(connection_id.clone()).await
    };
    log_transaction("commit", &connection_id, started, &result);
    result
}

#[tauri::command]
async fn rollback_transaction(connection_id: String) -> Result<(), String> {
    reject_unsupported_tx("rollback", &connection_id)?;
    let started = std::time::Instant::now();
    let result = if mssql::is_connected(&connection_id) {
        mssql::rollback_transaction(connection_id.clone()).await
    } else {
        rollback_transaction_db(connection_id.clone()).await
    };
    log_transaction("rollback", &connection_id, started, &result);
    result
}

// MongoDB/DynamoDB have no manual-commit transactions: warn and reject with a clear error.
fn reject_unsupported_tx(verb: &str, connection_id: &str) -> Result<(), String> {
    let (engine, label) = if mongo::is_connected(connection_id) {
        ("mongodb", "MongoDB")
    } else if dynamo::is_connected(connection_id) {
        ("dynamodb", "DynamoDB")
    } else {
        return Ok(());
    };
    log::warn!(
        "{}",
        logging::format_tx_unsupported(verb, connection_id, engine)
    );
    Err(format!(
        "manual-commit transactions are not supported for {label}"
    ))
}

#[tauri::command]
fn transaction_state(connection_id: String) -> bool {
    let open = transaction_open(&connection_id);
    log::debug!("db: transaction_state connection_id={connection_id} open={open}");
    open
}

fn transaction_open(connection_id: &str) -> bool {
    // Mongo/DynamoDB never have an open manual-commit tx; the SQL registry returns false for any
    // unknown id.
    if mongo::is_connected(connection_id) || dynamo::is_connected(connection_id) {
        return false;
    }
    if mssql::is_connected(connection_id) {
        return mssql::transaction_state(connection_id);
    }
    transaction_state_db(connection_id.to_string())
}

// Approximate total row/document count for the giant-DB guardrail - catalog estimates, not
// COUNT(*), so it stays fast on huge databases (see backup::estimate_rows_query). Routes Mongo vs
// SQL by the engine tag like backup_database. The FE compares this against its size limit BEFORE
// opening the save dialog and blocks an over-limit backup. SQLite returns 0 (its file-copy backup
// is never gated).
#[tauri::command]
async fn estimate_backup_rows(config: serde_json::Value) -> Result<i64, String> {
    let engine = config_engine(&config).unwrap_or("?").to_string();
    let started = std::time::Instant::now();
    let result = estimate_rows_for(&engine, config).await;
    log_db_outcome(
        log::Level::Info,
        "estimate_backup_rows",
        &format!("engine={engine}"),
        started,
        &result,
        |rows| format!("rows={rows}"),
    );
    result
}

async fn estimate_rows_for(engine: &str, config: serde_json::Value) -> Result<i64, String> {
    if engine == "mongodb" {
        return match serde_json::from_value::<MongoConfig>(config) {
            Ok(mongo_config) => backup::estimate_mongo_rows(mongo_config).await,
            Err(error) => Err(error.to_string()),
        };
    }
    if engine == "sqlserver" {
        return match serde_json::from_value::<MssqlConfig>(config) {
            Ok(mssql_config) => mssql::estimate_rows(&mssql_config).await,
            Err(error) => Err(error.to_string()),
        };
    }
    if engine == "dynamodb" {
        return match serde_json::from_value::<DynamoConfig>(config) {
            Ok(dynamo_config) => backup::estimate_dynamo_rows(dynamo_config).await,
            Err(error) => Err(error.to_string()),
        };
    }
    match serde_json::from_value::<ConnectionConfig>(config) {
        Ok(sql_config) => backup::estimate_sql_rows(sql_config).await,
        Err(error) => Err(error.to_string()),
    }
}

// Exports a database to `path`: a native data-only INSERT dump (Postgres/MySQL), a file copy
// (SQLite), or an Extended-JSON JSONL export (MongoDB) - purequery generates it over its own connection,
// no external tool. Takes the raw config like connect_database (the pool holds no config) and peeks
// the `engine` tag to route Mongo vs SQL. No open connection is required - the backup opens its own.
// Progress is the backend log stream (Logs tab); the returned summary drives the FE toast.
#[tauri::command]
async fn backup_database(
    config: serde_json::Value,
    path: String,
) -> Result<backup::BackupSummary, String> {
    let engine = config_engine(&config).unwrap_or("?").to_string();
    let started = std::time::Instant::now();
    let spec = if engine == "mongodb" {
        serde_json::from_value::<MongoConfig>(config)
            .map(|mongo_config| backup::backup_spec_mongo(&mongo_config, &path))
            .map_err(|error| error.to_string())
    } else if engine == "sqlserver" {
        serde_json::from_value::<MssqlConfig>(config)
            .map(|mssql_config| backup::backup_spec_mssql(&mssql_config, &path))
            .map_err(|error| error.to_string())
    } else if engine == "dynamodb" {
        serde_json::from_value::<DynamoConfig>(config)
            .map(|dynamo_config| backup::backup_spec_dynamo(&dynamo_config, &path))
            .map_err(|error| error.to_string())
    } else {
        serde_json::from_value::<ConnectionConfig>(config)
            .map(|sql_config| backup::backup_spec_sql(&sql_config, &path))
            .map_err(|error| error.to_string())
    };
    let result = match spec {
        Ok(spec) => backup::run_backup(spec).await,
        Err(error) => Err(error),
    };
    let ms = started.elapsed().as_millis();
    match &result {
        Ok(summary) => log::info!(
            "{}",
            logging::format_backup_ok(&engine, &summary.path, summary.bytes, ms)
        ),
        Err(error) => log::error!("{}", logging::format_backup_err(&engine, ms, error)),
    }
    result
}

async fn run_workspace_fs<T: Send + 'static>(
    job: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(job)
        .await
        .map_err(|error| error.to_string())
        .and_then(|result| result)
}

fn log_workspace<T>(
    level: log::Level,
    verb: &str,
    root: &str,
    started: std::time::Instant,
    result: &Result<T, String>,
    detail: impl Fn(&T) -> String,
) {
    let ms = started.elapsed().as_millis();
    match result {
        Ok(value) => log::log!(
            level,
            "{}",
            logging::format_workspace_ok(verb, root, &detail(value), ms)
        ),
        Err(error) => log::error!("{}", logging::format_workspace_err(verb, root, ms, error)),
    }
}

// Reads the managed workspace files under `root` (relative path -> text) with std::fs, so any
// folder the OS lets the user read works - no webview fs scope involved.
#[tauri::command]
async fn workspace_read(root: String) -> Result<workspace_fs::FileMap, String> {
    let started = std::time::Instant::now();
    let path = std::path::PathBuf::from(&root);
    let result = run_workspace_fs(move || workspace_fs::read_workspace(&path)).await;
    log_workspace(log::Level::Info, "read", &root, started, &result, |files| {
        format!("files={}", files.len())
    });
    result
}

// Writes/removes workspace files under `root` (paths relative to it; `..`/absolute rejected).
// Debug level on success: a rename writes once per keystroke.
#[tauri::command]
async fn workspace_apply(
    root: String,
    write: workspace_fs::FileMap,
    remove: Vec<String>,
    remove_dirs: Vec<String>,
) -> Result<(), String> {
    let started = std::time::Instant::now();
    let counts = format!("written={} removed={}", write.len(), remove.len());
    let path = std::path::PathBuf::from(&root);
    let result = run_workspace_fs(move || {
        workspace_fs::apply_workspace(&path, &write, &remove, &remove_dirs)
    })
    .await;
    log_workspace(log::Level::Debug, "apply", &root, started, &result, |_| {
        counts.clone()
    });
    result
}

// One file-log line per tx lifecycle command (begin/commit/rollback), mirroring log_query_outcome.
fn log_transaction(
    verb: &str,
    connection_id: &str,
    started: std::time::Instant,
    result: &Result<(), String>,
) {
    let ms = started.elapsed().as_millis();
    match result {
        Ok(()) => log::info!("transaction {verb} connection_id={connection_id} ok ({ms}ms)"),
        Err(error) => {
            log::error!("transaction {verb} connection_id={connection_id} failed ({ms}ms): {error}")
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    sqlx::any::install_default_drivers();

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            logging::init(app.handle());
            log::info!("app: setup complete");
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            greet,
            connect_database,
            disconnect_database,
            fetch_table,
            count_table,
            apply_mutations,
            execute_sql,
            execute_mongo,
            cancel_query,
            fetch_schema,
            fetch_table_structure,
            fetch_database_objects,
            begin_transaction,
            commit_transaction,
            rollback_transaction,
            transaction_state,
            estimate_backup_rows,
            backup_database,
            workspace_read,
            workspace_apply,
            logging::log_message,
            logging::read_launch_log,
            redact::set_log_redactions,
            delta_update::update_check,
            delta_update::update_install
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|_, event| {
            if let tauri::RunEvent::Exit = event {
                log::info!("app: exit");
            }
        });
}

#[cfg(test)]
mod tests {
    use super::greet;

    #[test]
    fn should_greet_with_name_when_given_one() {
        assert_eq!(greet("World"), "Hello, World! Greetings from Tauri.");
    }

    #[test]
    fn should_greet_with_empty_name_when_name_is_blank() {
        assert_eq!(greet(""), "Hello, ! Greetings from Tauri.");
    }
}
