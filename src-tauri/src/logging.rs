// Pure helper for the per-launch log file stem. Takes already-decomposed
// local-time date/time components so the test is fully deterministic - no clock,
// no filesystem, no time crate. Returns "purequery-<YYYYMMDDHHMMSS>" (14 digits,
// zero-padded), matching the docs/features/* folder timestamp convention.
pub fn launch_log_name(
    year: i32,
    month: u32,
    day: u32,
    hour: u32,
    minute: u32,
    second: u32,
) -> String {
    format!("purequery-{year:04}{month:02}{day:02}{hour:02}{minute:02}{second:02}")
}

// Per-launch log file stem from the current local wall-clock. Local time (not
// UTC) so the stamp matches the docs/features/* folder convention. Impure (reads
// the clock); the formatting it delegates to is the pure, tested part above.
pub fn current_launch_log_name() -> String {
    use chrono::{Datelike, Local, Timelike};
    let now = Local::now();
    launch_log_name(
        now.year(),
        now.month(),
        now.day(),
        now.hour(),
        now.minute(),
        now.second(),
    )
}

// Register file logging, best-effort. A fresh purequery-<YYYYMMDDHHMMSS>.log per launch
// in the OS app-log dir (macOS ~/Library/Logs/com.pzielinski.purequery/). KeepAll + a
// large size cap so a whole session lands in one file, never rotated away mid-run.
// Logging is a side channel: if the log dir is unwritable we skip it and the app
// still launches (the LogDir target would otherwise error out of app setup).
fn redacting_format(
    out: tauri_plugin_log::fern::FormatCallback,
    message: &std::fmt::Arguments,
    _record: &log::Record,
) {
    out.finish(format_args!(
        "{}",
        crate::redact::redact(&message.to_string())
    ));
}

pub fn init<R: tauri::Runtime>(app: &tauri::AppHandle<R>) {
    use tauri_plugin_log::{Target, TargetKind};

    let log_name = current_launch_log_name();
    // `targets` REPLACES the builder's seeded defaults ([Stdout, LogDir{None}]);
    // `target` would push, leaving a stray app-name `purequery.log` + a duplicate
    // Stdout. We want exactly Stdout + our single per-launch file + the Webview
    // target, which forwards every record to the frontend as a `log://log` event
    // (F18 Session Logs tab, via attachLogger). Webview is ADDITIVE - the file
    // still receives each line exactly once.
    let plugin = tauri_plugin_log::Builder::new()
        .targets([
            Target::new(TargetKind::Stdout).format(redacting_format),
            Target::new(TargetKind::LogDir {
                file_name: Some(log_name.clone()),
            })
            .format(redacting_format),
            Target::new(TargetKind::Webview).format(redacting_format),
        ])
        .level(log::LevelFilter::Info)
        .level_for("purequery_lib", log::LevelFilter::Debug)
        .rotation_strategy(tauri_plugin_log::RotationStrategy::KeepAll)
        .max_file_size(50_000_000)
        .build();

    if app.plugin(plugin).is_err() {
        eprintln!("purequery: file logging disabled (log dir unwritable)");
        return;
    }
    log::info!("purequery starting (log file {log_name}.log)");
}

// Frontend -> file-log bridge. The webview calls invoke("log_message", { level,
// message }) and the line lands in the same per-launch file as the backend's own
// log::info! calls. Best-effort on the FE side; here we just map the level.
#[tauri::command]
pub fn log_message(level: String, message: String) {
    log::log!(log_level(&level), "{message}");
}

pub fn log_level(level: &str) -> log::Level {
    match level {
        "trace" => log::Level::Trace,
        "debug" => log::Level::Debug,
        "warn" => log::Level::Warn,
        "error" => log::Level::Error,
        _ => log::Level::Info,
    }
}

// Structured `key=value` file-log lines, one per backend command invocation. Pure (no clock, no
// I/O): the impure `Instant` timing + `log::` emission lives at the lib.rs dispatcher, mirroring
// the launch_log_name pure/impure split above. Elapsed millis are passed in already computed.
pub fn format_connect_ok(id: &str, engine: &str, tables: usize, ms: u128) -> String {
    format!("connect connection_id={id} engine={engine} tables={tables} ({ms}ms)")
}

pub fn format_connect_err(id: &str, engine: &str, ms: u128, error: &str) -> String {
    format!("connect connection_id={id} engine={engine} failed ({ms}ms): {error}")
}

pub fn format_disconnect(id: &str) -> String {
    format!("disconnect connection_id={id}")
}

pub fn format_query_ok(kind: &str, id: &str, statements: usize, rows: usize, ms: u128) -> String {
    format!("query kind={kind} connection_id={id} statements={statements} rows={rows} ({ms}ms)")
}

pub fn format_query_err(kind: &str, id: &str, ms: u128, error: &str) -> String {
    format!("query kind={kind} connection_id={id} failed ({ms}ms): {error}")
}

pub fn format_mutations(id: &str, table: &str, affected: u64, ms: u128) -> String {
    format!("mutations connection_id={id} table={table} affected={affected} ({ms}ms)")
}

pub fn format_backup_ok(engine: &str, path: &str, bytes: u64, ms: u128) -> String {
    format!("backup engine={engine} path={path} bytes={bytes} ({ms}ms)")
}

pub fn format_backup_err(engine: &str, ms: u128, error: &str) -> String {
    format!("backup engine={engine} failed ({ms}ms): {error}")
}

pub fn format_db_ok(command: &str, fields: &str, detail: &str, ms: u128) -> String {
    format!("db: {command} {fields} {detail} ({ms}ms)")
}

pub fn format_db_err(command: &str, fields: &str, ms: u128, error: &str) -> String {
    format!("db: {command} {fields} failed ({ms}ms): {error}")
}

pub fn format_redactions(count: usize) -> String {
    format!("app: log redactions set count={count}")
}

pub fn format_tx_unsupported(verb: &str, connection_id: &str, engine: &str) -> String {
    format!("db: transaction {verb} connection_id={connection_id} engine={engine} unsupported")
}

// A cancelled connect/query rejects with this sentinel (db::CANCEL_SENTINEL). The dispatcher uses
// this to suppress the error log line - a user Cancel is neutral, not a failure.
pub fn is_cancel_sentinel(error: &str) -> bool {
    error == crate::db::CANCEL_SENTINEL
}

#[cfg(test)]
mod tests {
    use super::{
        format_backup_err, format_backup_ok, format_connect_err, format_connect_ok,
        format_disconnect, format_mutations, format_query_err, format_query_ok, is_cancel_sentinel,
        launch_log_name,
    };

    // behavior: backup-ok line reports engine, path, byte count and elapsed ms
    #[test]
    fn should_format_backup_ok_line_with_engine_path_bytes_and_ms() {
        assert_eq!(
            format_backup_ok("postgres", "/tmp/x.dump", 2048, 91),
            "backup engine=postgres path=/tmp/x.dump bytes=2048 (91ms)"
        );
    }

    // behavior: backup-err line reports engine, ms and the error tail
    #[test]
    fn should_format_backup_err_line_with_engine_ms_and_error() {
        assert_eq!(
            format_backup_err("mysql", 12, "connection refused"),
            "backup engine=mysql failed (12ms): connection refused"
        );
    }

    // behavior: connect-ok line reports id, engine, table count and elapsed ms
    #[test]
    fn should_format_connect_ok_line_with_id_engine_tables_and_ms() {
        assert_eq!(
            format_connect_ok("db1", "postgres", 12, 34),
            "connect connection_id=db1 engine=postgres tables=12 (34ms)"
        );
    }

    // behavior: connect-error line reports id, engine, elapsed ms and the error message
    #[test]
    fn should_format_connect_err_line_with_id_engine_ms_and_error() {
        assert_eq!(
            format_connect_err("db1", "mysql", 40, "connection refused"),
            "connect connection_id=db1 engine=mysql failed (40ms): connection refused"
        );
    }

    // behavior: disconnect line reports only the connection id
    #[test]
    fn should_format_disconnect_line_with_id() {
        assert_eq!(format_disconnect("db1"), "disconnect connection_id=db1");
    }

    // behavior: query-ok line reports kind, id, statement count, summed rows and ms
    #[test]
    fn should_format_query_ok_line_with_kind_id_statements_rows_and_ms() {
        assert_eq!(
            format_query_ok("sql", "db1", 3, 150, 42),
            "query kind=sql connection_id=db1 statements=3 rows=150 (42ms)"
        );
    }

    // behavior: query-error line reports kind, id, elapsed ms and the error message
    #[test]
    fn should_format_query_err_line_with_kind_id_ms_and_error() {
        assert_eq!(
            format_query_err("mongo", "db1", 5, "bad filter"),
            "query kind=mongo connection_id=db1 failed (5ms): bad filter"
        );
    }

    // behavior: mutations line reports id, table, rows affected and ms
    #[test]
    fn should_format_mutations_line_with_id_table_affected_and_ms() {
        assert_eq!(
            format_mutations("db1", "public.users", 4, 7),
            "mutations connection_id=db1 table=public.users affected=4 (7ms)"
        );
    }

    // behavior: the cancel sentinel is recognised, a normal error is not
    #[test]
    fn should_detect_cancel_sentinel_and_reject_normal_errors() {
        assert!(is_cancel_sentinel("__cancelled__"));
        assert!(!is_cancel_sentinel("connection refused"));
    }

    // behavior
    #[test]
    fn should_format_launch_name_as_purequery_plus_14_digits() {
        assert_eq!(
            launch_log_name(2026, 6, 25, 22, 38, 47),
            "purequery-20260625223847"
        );
    }

    // behavior
    #[test]
    fn should_zero_pad_single_digit_fields() {
        assert_eq!(launch_log_name(2026, 1, 2, 3, 4, 5), "purequery-20260102030405");
    }

    // behavior
    #[test]
    fn should_match_feature_folder_timestamp_shape() {
        let name = launch_log_name(2026, 6, 25, 22, 38, 47);
        let stamp = name
            .strip_prefix("purequery-")
            .expect("name must start with purequery-");
        assert_eq!(stamp.len(), 14);
        assert!(stamp.chars().all(|c| c.is_ascii_digit()));
    }
}

// STACK-F1: leveled facade bridge + one generic line shape for every remaining #[tauri::command].
#[cfg(test)]
mod action_logging_tests {
    use super::{format_db_err, format_db_ok, format_redactions, format_tx_unsupported, log_level};

    // behavior (AC-002): each facade level maps to the same log::Level (no remap); trace has its own
    // arm and an unknown level falls back to Info.
    #[test]
    fn should_map_each_facade_level_to_the_same_log_level() {
        assert_eq!(log_level("trace"), log::Level::Trace);
        assert_eq!(log_level("debug"), log::Level::Debug);
        assert_eq!(log_level("info"), log::Level::Info);
        assert_eq!(log_level("warn"), log::Level::Warn);
        assert_eq!(log_level("error"), log::Level::Error);
        assert_eq!(log_level("verbose"), log::Level::Info);
    }

    // behavior (AC-024, TC-027): the ok line of every newly logged command is "db: <command>
    // <fields> <detail> (<ms>ms)" with whitespace-free key=value fields.
    #[test]
    fn should_format_db_ok_line_for_each_newly_logged_command() {
        let cases = [
            (
                "fetch_table",
                "connection_id=c1 table=public.users",
                "rows=50",
                "db: fetch_table connection_id=c1 table=public.users rows=50 (12ms)",
            ),
            (
                "count_table",
                "connection_id=c1 table=users",
                "count=7",
                "db: count_table connection_id=c1 table=users count=7 (12ms)",
            ),
            (
                "fetch_schema",
                "connection_id=c1",
                "tables=3",
                "db: fetch_schema connection_id=c1 tables=3 (12ms)",
            ),
            (
                "fetch_table_structure",
                "connection_id=c1 table=public.users",
                "columns=4",
                "db: fetch_table_structure connection_id=c1 table=public.users columns=4 (12ms)",
            ),
            (
                "fetch_database_objects",
                "connection_id=c1 kind=views",
                "objects=2",
                "db: fetch_database_objects connection_id=c1 kind=views objects=2 (12ms)",
            ),
            (
                "estimate_backup_rows",
                "engine=postgres",
                "rows=1000",
                "db: estimate_backup_rows engine=postgres rows=1000 (12ms)",
            ),
        ];
        for (command, fields, detail, expected) in cases {
            assert_eq!(format_db_ok(command, fields, detail, 12), expected);
        }
    }

    // behavior (AC-025, TC-027): the Err branch of every newly logged command is "db: <command>
    // <fields> failed (<ms>ms): <error>".
    #[test]
    fn should_format_db_err_line_for_each_newly_logged_command() {
        let cases = [
            (
                "fetch_table",
                "connection_id=c1 table=public.users",
                "db: fetch_table connection_id=c1 table=public.users failed (9ms): relation does not exist",
            ),
            (
                "count_table",
                "connection_id=c1 table=users",
                "db: count_table connection_id=c1 table=users failed (9ms): relation does not exist",
            ),
            (
                "fetch_schema",
                "connection_id=c1",
                "db: fetch_schema connection_id=c1 failed (9ms): relation does not exist",
            ),
            (
                "fetch_table_structure",
                "connection_id=c1 table=public.users",
                "db: fetch_table_structure connection_id=c1 table=public.users failed (9ms): relation does not exist",
            ),
            (
                "fetch_database_objects",
                "connection_id=c1 kind=views",
                "db: fetch_database_objects connection_id=c1 kind=views failed (9ms): relation does not exist",
            ),
            (
                "estimate_backup_rows",
                "engine=postgres",
                "db: estimate_backup_rows engine=postgres failed (9ms): relation does not exist",
            ),
        ];
        for (command, fields, expected) in cases {
            assert_eq!(
                format_db_err(command, fields, 9, "relation does not exist"),
                expected
            );
        }
    }

    // behavior (AC-014): the redaction line carries the count only, never a value.
    #[test]
    fn should_format_redactions_line_with_count_only() {
        assert_eq!(format_redactions(3), "app: log redactions set count=3");
    }

    // behavior (AC-026, TC-029): a transaction verb rejected for a non-SQL engine names the verb,
    // the connection id and the engine.
    #[test]
    fn should_format_unsupported_transaction_line_with_verb_connection_and_engine() {
        assert_eq!(
            format_tx_unsupported("begin", "c1", "mongodb"),
            "db: transaction begin connection_id=c1 engine=mongodb unsupported"
        );
    }
}
