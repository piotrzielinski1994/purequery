// Windows resolves `localhost` to `::1` before `127.0.0.1`; under WSL2 mirrored networking a port
// published from WSL never answers on `[::1]`, so the driver's IPv6 attempt hangs past the connect
// timeout. Probe each loopback address IPv4-first (the JVM order DBeaver uses) and hand the driver the
// first one that accepts. Only `localhost` is rewritten: a real hostname must reach TLS/SNI as typed.
use std::net::SocketAddr;
use std::time::Duration;
use tokio::net::{lookup_host, TcpStream};

const PROBE_TIMEOUT: Duration = Duration::from_secs(2);

pub async fn reachable_host(host: &str, port: u16) -> String {
    if !host.eq_ignore_ascii_case("localhost") {
        return host.to_string();
    }
    let Ok(addrs) = lookup_host((host, port)).await else {
        return host.to_string();
    };
    let mut addrs: Vec<SocketAddr> = addrs.collect();
    addrs.sort_by_key(SocketAddr::is_ipv6);
    for addr in addrs {
        if let Ok(Ok(_)) = tokio::time::timeout(PROBE_TIMEOUT, TcpStream::connect(addr)).await {
            return match addr {
                SocketAddr::V4(v4) => v4.ip().to_string(),
                SocketAddr::V6(v6) => format!("[{}]", v6.ip()),
            };
        }
    }
    host.to_string()
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::net::TcpListener;

    #[tokio::test]
    async fn should_keep_a_non_localhost_host_unchanged() {
        assert_eq!(reachable_host("db.internal", 5432).await, "db.internal");
    }

    #[tokio::test]
    async fn should_pick_ipv4_loopback_when_localhost_listens_on_ipv4() {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        assert_eq!(reachable_host("localhost", port).await, "127.0.0.1");
    }

    #[tokio::test]
    async fn should_pick_ipv6_loopback_when_localhost_listens_only_on_ipv6() {
        let resolves_v6 = lookup_host(("localhost", 0))
            .await
            .map(|mut addrs| addrs.any(|addr| addr.is_ipv6()))
            .unwrap_or(false);
        let Ok(listener) = TcpListener::bind("[::1]:0").await else {
            return;
        };
        if !resolves_v6 {
            return;
        }
        let port = listener.local_addr().unwrap().port();
        assert_eq!(reachable_host("localhost", port).await, "[::1]");
    }

    #[tokio::test]
    async fn should_keep_localhost_when_nothing_listens() {
        let port = TcpListener::bind("127.0.0.1:0")
            .await
            .unwrap()
            .local_addr()
            .unwrap()
            .port();
        assert_eq!(reachable_host("localhost", port).await, "localhost");
    }
}
