//! The live price feed: the coin's price about once a second, straight
//! from the exchanges' public tickers, so the screens move between trading
//! steps. It is for showing only: every trading decision is made by the
//! backend's trading step, on its own readings.
//!
//! This module names the tickers and reads their answers; the app does the
//! asking.

use serde_json::Value;

/// Coinbase's public ticker for ZEC.
pub const COINBASE_URL: &str = "https://api.exchange.coinbase.com/products/ZEC-USD/ticker";
/// Kraken's, used when Coinbase doesn't answer.
pub const KRAKEN_URL: &str = "https://api.kraken.com/0/public/Ticker?pair=ZECUSD";

/// Coinbase's public ticker for a coin ("ZEC", "BTC", ...); None for a
/// name that isn't a plain coin symbol.
pub fn coinbase_url(coin: &str) -> Option<String> {
    let coin = coin.trim().to_ascii_uppercase();
    (!coin.is_empty() && coin.len() <= 10 && coin.chars().all(|c| c.is_ascii_alphanumeric()))
        .then(|| format!("https://api.exchange.coinbase.com/products/{coin}-USD/ticker"))
}

/// Kraken's ticker for a coin, where Kraken's pair name is known.
pub fn kraken_url(coin: &str) -> Option<String> {
    let pair = match coin.trim().to_ascii_uppercase().as_str() {
        "ZEC" => "ZECUSD",
        "BTC" => "XBTUSD",
        "ETH" => "ETHUSD",
        "SOL" => "SOLUSD",
        "XRP" => "XRPUSD",
        "DOGE" => "XDGUSD",
        _ => return None,
    };
    Some(format!(
        "https://api.kraken.com/0/public/Ticker?pair={pair}"
    ))
}
/// The least time between two requests.
pub const EVERY_MS: u64 = 1_000;
/// How long the screens' "I'm showing prices" lasts without being renewed.
pub const WANTED_FOR_MS: u64 = 5_000;

/// A number that the exchanges send as a string.
fn number(value: &Value) -> Option<f64> {
    let n = match value {
        Value::String(text) => text.trim().parse().ok()?,
        other => other.as_f64()?,
    };
    (f64::is_finite(n) && n > 0.0).then_some(n)
}

/// The middle of a bid and an ask, when both make sense.
fn mid(bid: Option<f64>, ask: Option<f64>) -> Option<f64> {
    match (bid, ask) {
        (Some(bid), Some(ask)) if ask >= bid => Some((bid + ask) / 2.0),
        _ => None,
    }
}

/// The price in Coinbase's answer: the middle of bid and ask, or else the
/// last trade.
pub fn coinbase(body: &str) -> Option<f64> {
    let json: Value = serde_json::from_str(body).ok()?;
    mid(number(&json["bid"]), number(&json["ask"])).or_else(|| number(&json["price"]))
}

/// The price in Kraken's answer: the middle of the best bid and ask of the
/// one pair asked for, or else its last trade.
pub fn kraken(body: &str) -> Option<f64> {
    let json: Value = serde_json::from_str(body).ok()?;
    let pair = json["result"].as_object()?.values().next()?;
    mid(number(&pair["b"][0]), number(&pair["a"][0])).or_else(|| number(&pair["c"][0]))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_coin_gets_its_own_tickers() {
        assert_eq!(
            coinbase_url("eth").as_deref(),
            Some("https://api.exchange.coinbase.com/products/ETH-USD/ticker")
        );
        assert_eq!(coinbase_url("ZEC").as_deref(), Some(COINBASE_URL));
        assert_eq!(coinbase_url("../x"), None);
        assert_eq!(kraken_url("ZEC").as_deref(), Some(KRAKEN_URL));
        assert!(kraken_url("BTC").unwrap().ends_with("XBTUSD"));
        assert_eq!(kraken_url("HYPE"), None);
    }

    #[test]
    fn coinbase_gives_the_middle_of_bid_and_ask() {
        let body = r#"{"ask":"731.20","bid":"731.10","volume":"1","trade_id":1,"price":"731.00","size":"0.1","time":"2026-11-25T23:08:18Z"}"#;
        assert!((coinbase(body).unwrap() - 731.15).abs() < 1e-9);
        // Without a book, the last trade.
        assert_eq!(coinbase(r#"{"price":"731.00"}"#), Some(731.0));
        // A crossed or empty book is not a price.
        assert_eq!(coinbase(r#"{"ask":"1","bid":"2"}"#), None);
        assert_eq!(coinbase(r#"{"message":"NotFound"}"#), None);
        assert_eq!(coinbase("<html>"), None);
    }

    #[test]
    fn kraken_gives_the_middle_of_its_one_pair() {
        let body = r#"{"error":[],"result":{"XZECZUSD":{"a":["731.30","1","1.000"],"b":["731.10","2","2.000"],"c":["731.00","0.1"]}}}"#;
        assert!((kraken(body).unwrap() - 731.2).abs() < 1e-9);
        assert_eq!(
            kraken(r#"{"error":[],"result":{"XZECZUSD":{"c":["731.00","0.1"]}}}"#),
            Some(731.0)
        );
        assert_eq!(kraken(r#"{"error":["EQuery:Unknown asset pair"]}"#), None);
        assert_eq!(kraken(r#"{"error":[],"result":{}}"#), None);
    }
}
