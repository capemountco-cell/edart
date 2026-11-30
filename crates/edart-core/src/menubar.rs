//! The menu bar title: today's trading at a glance, worked out from the
//! backend's trade history (the Mac no longer trades, so its own trading
//! loop has nothing to say). Only trades since the current setup began
//! count, as on the Dashboard.

use serde_json::Value;

use crate::apirun::local_midnight;
use crate::ledger::Now;

/// Today's figures for the menu bar.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Today {
    /// After fees, as Kalshi reports it.
    pub profit_cents: f64,
    pub trades: u32,
    pub wins: u32,
}

/// Seconds since 1970 for an ISO 8601 time such as
/// "2026-11-29T11:27:00Z" or "2026-11-26T02:23:33.996192+00:00".
pub fn iso_unix(text: &str) -> Option<i64> {
    let b = text.trim().as_bytes();
    let num = |from: usize, len: usize| -> Option<i64> {
        let part = b.get(from..from + len)?;
        part.iter().try_fold(0i64, |acc, c| {
            c.is_ascii_digit().then(|| acc * 10 + i64::from(c - b'0'))
        })
    };
    let (year, month, day) = (num(0, 4)?, num(5, 2)?, num(8, 2)?);
    if b.get(4) != Some(&b'-') || b.get(7) != Some(&b'-') {
        return None;
    }
    if !matches!(b.get(10), Some(b'T') | Some(b't') | Some(b' ')) {
        return None;
    }
    let (hour, minute, second) = (num(11, 2)?, num(14, 2)?, num(17, 2)?);
    if !(1..=12).contains(&month) || !(1..=31).contains(&day) || hour > 23 || minute > 59 {
        return None;
    }
    // Skip a fraction of a second, then read the zone.
    let mut i = 19;
    if b.get(i) == Some(&b'.') {
        i += 1;
        while b.get(i).is_some_and(u8::is_ascii_digit) {
            i += 1;
        }
    }
    let offset = match b.get(i) {
        None | Some(b'Z') | Some(b'z') => 0,
        Some(sign @ (b'+' | b'-')) => {
            let h = num(i + 1, 2)?;
            let m = if b.get(i + 3) == Some(&b':') {
                num(i + 4, 2)?
            } else {
                num(i + 3, 2)?
            };
            let secs = h * 3600 + m * 60;
            if *sign == b'+' {
                secs
            } else {
                -secs
            }
        }
        Some(_) => return None,
    };
    // Days from 1970-01-01 to the date (proleptic Gregorian).
    let y = if month <= 2 { year - 1 } else { year };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let mp = (month + 9) % 12;
    let doy = (153 * mp + 2) / 5 + day - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    let days = era * 146_097 + doe - 719_468;
    Some(days * 86_400 + hour * 3600 + minute * 60 + second - offset)
}

/// Today's trades since the current setup began (local midnight when the
/// history doesn't say when it began), from GET /api/kalshi/history's
/// answer. None when the answer has no trades list.
pub fn today_from_history(history: &Value, now: Now) -> Option<Today> {
    let trades = history.get("trades")?.as_array()?;
    let setup = history
        .get("setup")
        .and_then(|s| s.get("since"))
        .and_then(Value::as_str)
        .and_then(iso_unix)
        .filter(|&since| since <= now.unix);
    let start = local_midnight(now).max(setup.unwrap_or(i64::MIN));
    let mut today = Today {
        profit_cents: 0.0,
        trades: 0,
        wins: 0,
    };
    for t in trades {
        let at = ["openedAt", "closedAt"]
            .iter()
            .find_map(|k| t.get(*k).and_then(Value::as_str).and_then(iso_unix));
        let Some(at) = at else { continue };
        if at < start || at > now.unix + 60 {
            continue;
        }
        let profit = t
            .get("profitCents")
            .and_then(Value::as_f64)
            .filter(|p| p.is_finite())
            .unwrap_or(0.0);
        today.trades += 1;
        today.profit_cents += profit;
        if profit > 0.0 {
            today.wins += 1;
        }
    }
    Some(today)
}

/// The menu bar title: "▼ $2.64 · 35" (profit after fees, then trades).
pub fn title(today: Today) -> String {
    let cents = today.profit_cents;
    let money = if cents < 0.0 {
        format!("▼ ${:.2}", -cents / 100.0)
    } else {
        format!("▲ ${:.2}", cents / 100.0)
    };
    format!("{money} · {}", today.trades)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn reads_iso_times() {
        assert_eq!(iso_unix("1970-01-01T00:00:00Z"), Some(0));
        assert_eq!(iso_unix("2026-11-29T11:27:00Z"), Some(1_795_951_620));
        assert_eq!(
            iso_unix("2026-11-26T02:23:33.996192Z"),
            iso_unix("2026-11-26T02:23:33Z")
        );
        assert_eq!(
            iso_unix("2026-11-29T03:27:00-08:00"),
            iso_unix("2026-11-29T11:27:00Z")
        );
        assert_eq!(
            iso_unix("2026-11-29T12:27:00+0100"),
            iso_unix("2026-11-29T11:27:00Z")
        );
        assert_eq!(iso_unix("2024-02-29T00:00:00Z"), Some(1_709_164_800));
        assert_eq!(iso_unix("not a time"), None);
        assert_eq!(iso_unix("2026-13-01T00:00:00Z"), None);
    }

    /// 2:00 PM in Las Vegas (UTC-8) on Nov 29, 2026.
    fn vegas_2pm() -> Now {
        Now {
            unix: iso_unix("2026-11-29T22:00:00Z").unwrap(),
            utc_offset: -8 * 3600,
        }
    }

    fn trade(opened: &str, profit: f64) -> Value {
        json!({ "openedAt": opened, "closedAt": opened, "profitCents": profit })
    }

    #[test]
    fn counts_only_this_setup_today() {
        let history = json!({
            "trades": [
                trade("2026-11-29T21:00:00Z", 50.0),   // 1 PM: counts
                trade("2026-11-29T12:00:00Z", -80.0),  // 4 AM, before the setup
                trade("2026-11-28T23:00:00Z", 10.0),   // yesterday
                trade("2026-11-29T20:00:00Z", -20.0),  // noon: counts
            ],
            "setup": { "since": "2026-11-29T15:00:00Z" } // 7 AM
        });
        let today = today_from_history(&history, vegas_2pm()).unwrap();
        assert_eq!(today.trades, 2);
        assert_eq!(today.wins, 1);
        assert!((today.profit_cents - 30.0).abs() < 1e-9);
        assert_eq!(title(today), "▲ $0.30 · 2");
    }

    #[test]
    fn without_a_setup_counts_from_local_midnight() {
        let history = json!({
            "trades": [
                trade("2026-11-29T12:00:00Z", -80.0),  // 4 AM Vegas: counts
                trade("2026-11-29T07:00:00Z", 10.0),   // 11 PM the day before
            ],
            "setup": null
        });
        let today = today_from_history(&history, vegas_2pm()).unwrap();
        assert_eq!(today.trades, 1);
        assert_eq!(title(today), "▼ $0.80 · 1");
        assert_eq!(today_from_history(&json!({}), vegas_2pm()), None);
    }
}
