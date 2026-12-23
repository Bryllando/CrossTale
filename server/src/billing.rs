//! No real charges. Local previews and Stripe test subscriptions are separate
//! namespaces. Neither can be used as a production entitlement.
use super::*;
use axum::{extract::State, http::HeaderMap};
use rusqlite::{params, OptionalExtension};

pub fn mode() -> &'static str {
    match env::var("CROSSTALES_STRIPE_TEST_KEY") {
        Ok(k) if k.starts_with("sk_test_") => "stripe-test",
        Ok(_) => "disabled",
        Err(_)
            if cfg!(debug_assertions)
                && env::var("CROSSTALES_PREVIEW").as_deref() != Ok("0")
                && env::var("CROSSTALES_HTTPS").as_deref() != Ok("1")
                && env::var("CROSSTALES_ADDR")
                    .unwrap_or_else(|_| "127.0.0.1:8787".into())
                    .parse::<std::net::SocketAddr>()
                    .is_ok_and(|a| a.ip().is_loopback()) =>
        {
            "preview"
        }
        _ => "disabled",
    }
}
fn origin() -> String {
    env::var("CROSSTALES_ORIGIN")
        .unwrap_or_else(|_| "http://127.0.0.1:8787".into())
        .trim_end_matches('/')
        .to_owned()
}

fn unavailable() -> Error {
    Error(
        StatusCode::SERVICE_UNAVAILABLE,
        "Checkout is unavailable. Your edition has not changed.".into(),
    )
}

async fn stripe(path: &str, form: Option<&[(&str, &str)]>) -> Result<Value> {
    if mode() != "stripe-test" {
        return Err(unavailable());
    }
    let key = env::var("CROSSTALES_STRIPE_TEST_KEY").map_err(|_| unavailable())?;
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|_| unavailable())?;
    let url = format!("https://api.stripe.com/v1/{path}");
    let request = match form {
        Some(data) => client.post(url).form(data),
        None => client.get(url),
    };
    let reply = request
        .bearer_auth(key)
        .send()
        .await
        .map_err(|_| unavailable())?;
    if !reply.status().is_success() {
        return Err(unavailable());
    }
    reply.json().await.map_err(|_| unavailable())
}

pub async fn checkout(
    State(app): State<App>,
    headers: HeaderMap,
    Json(input): Json<Value>,
) -> Result<Json<Value>> {
    let tier = input["plan"].as_str().unwrap_or("").to_owned();
    if editions::catalog().get(&tier).is_none() {
        return Err(Error::bad("Choose a listed edition."));
    }
    let user = app.query(move |db| auth::owner(db, &headers)).await?;
    if mode() == "preview" {
        return app.query(move|db|{
            db.execute("INSERT INTO editions(author,source,plan,until) VALUES(?,'preview',?,CASE WHEN ?='storyteller' THEN unixepoch('now','+1 month','floor') END)
                    ON CONFLICT(author,source) DO UPDATE SET plan=excluded.plan,until=excluded.until",params![user,tier,tier])?;
            Ok(Json(json!({"edition":editions::summary(db,user)?})))
        }).await;
    }
    if mode() != "stripe-test" || tier == "wanderer" {
        return Err(unavailable());
    }
    let existing = app.query(move |db| editions::plan(db, user)).await?;
    if existing != "wanderer" {
        return Err(Error::bad("Manage your existing test plan first."));
    }
    let subscription = tier == "storyteller";
    let success = format!("{}/profile?tab=usage&checkout=return", origin());
    let cancel = format!("{}/plans?checkout=cancel", origin());
    let cents = (editions::catalog()[&tier]["price"].as_u64().unwrap() * 100).to_string();
    let label = format!(
        "CrosSTales {}",
        editions::catalog()[&tier]["name"].as_str().unwrap()
    );
    let reference = user.to_string();
    let mut fields = vec![
        (
            "mode",
            if subscription {
                "subscription"
            } else {
                "payment"
            },
        ),
        ("success_url", success.as_str()),
        ("cancel_url", cancel.as_str()),
        ("client_reference_id", reference.as_str()),
        ("metadata[plan]", tier.as_str()),
        ("line_items[0][price_data][currency]", "php"),
        ("line_items[0][price_data][unit_amount]", cents.as_str()),
        (
            "line_items[0][price_data][product_data][name]",
            label.as_str(),
        ),
        ("line_items[0][quantity]", "1"),
    ];
    if subscription {
        fields.push(("line_items[0][price_data][recurring][interval]", "month"))
    }
    let session = stripe("checkout/sessions", Some(&fields)).await?;
    let id = session["id"]
        .as_str()
        .filter(|s| s.starts_with("cs_test_"))
        .ok_or_else(unavailable)?
        .to_owned();
    let url = session["url"]
        .as_str()
        .filter(|s| s.starts_with("https://checkout.stripe.com/"))
        .ok_or_else(unavailable)?;
    app.query(move |db| {
        db.execute(
            "INSERT INTO editions(author,source,plan,checkout) VALUES(?,'stripe-test','wanderer',?)
            ON CONFLICT(author,source) DO UPDATE SET checkout=excluded.checkout",
            params![user, id],
        )?;
        Ok(())
    })
    .await?;
    Ok(Json(json!({"url":url})))
}

// The browser never chooses which session to verify. A redirect or a query
// parameter alone cannot grant access. Refresh on return and at renewal.
pub async fn verify(State(app): State<App>, headers: HeaderMap) -> Result<Json<Value>> {
    if mode() != "stripe-test" {
        return Err(unavailable());
    }
    let (user, id) = app
        .query(move |db| {
            let user = auth::owner(db, &headers)?;
            let id = db
                .query_row(
                    "SELECT checkout FROM editions WHERE author=? AND source='stripe-test'",
                    [user],
                    |r| r.get::<_, String>(0),
                )
                .optional()?;
            Ok((user, id))
        })
        .await?;
    let id = id.ok_or_else(|| Error::bad("No checkout was started for this account."))?;
    let s = stripe(
        &format!("checkout/sessions/{id}?expand[]=subscription"),
        None,
    )
    .await?;
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|_| unavailable())?
        .as_secs() as i64;
    let (tier, until) = verified_plan(&s, user, &id, now)?;
    let customer = s["customer"].as_str().map(String::from);
    app.query(move |db| {
        let changed = db.execute(
            "UPDATE editions SET plan=?,until=?,customer=? WHERE author=? AND source='stripe-test' AND checkout=?",
            params![tier,until,customer,user,id],
        )?;
        if changed != 1 { return Err(Error::conflict()) }
        Ok(Json(json!({"edition":editions::summary(db,user)?})))
    }).await
}

fn verified_plan(s: &Value, user: i64, id: &str, now: i64) -> Result<(String, Option<i64>)> {
    let tier = s["metadata"]["plan"].as_str().unwrap_or("").to_owned();
    if s["id"] != id
        || s["livemode"] != false
        || s["payment_status"] != "paid"
        || s["status"] != "complete"
        || s["client_reference_id"] != user.to_string()
        || !matches!(tier.as_str(), "storyteller" | "legend")
        || s["currency"] != "php"
        || s["amount_total"] != editions::catalog()[&tier]["price"].as_i64().unwrap() * 100
    {
        return Err(Error::bad(
            "Payment has not been verified. Your edition has not changed.",
        ));
    }
    let until = if tier == "storyteller" {
        let sub = &s["subscription"];
        if s["mode"] != "subscription" || sub["status"] != "active" {
            return Err(Error::bad("This subscription is not active."));
        }
        Some(
            sub["items"]["data"][0]["current_period_end"]
                .as_i64()
                .or_else(|| sub["current_period_end"].as_i64())
                .filter(|value| *value > now)
                .ok_or_else(unavailable)?,
        )
    } else {
        if s["mode"] != "payment" {
            return Err(unavailable());
        }
        None
    };
    Ok((tier, until))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn checks_session_owner_currency_amount_and_payment_before_unlocking() {
        let session = json!({"id":"cs_test_1","livemode":false,"payment_status":"paid","status":"complete",
            "metadata":{"plan":"legend"},"client_reference_id":"4","currency":"php","amount_total":250000,"mode":"payment"});
        let check = |s: &Value| verified_plan(s, 4, "cs_test_1", 100);
        assert!(matches!(check(&session), Ok((name, None)) if name=="legend"));
        for (field, value) in [
            ("id", json!("cs_test_2")),
            ("livemode", json!(true)),
            ("client_reference_id", json!("3")),
            ("currency", json!("usd")),
            ("amount_total", json!(14900)),
            ("payment_status", json!("unpaid")),
            ("status", json!("open")),
            ("mode", json!("subscription")),
        ] {
            let mut altered = session.clone();
            altered[field] = value;
            assert!(check(&altered).is_err(), "{field}");
        }
    }

    #[test]
    fn subscription_needs_an_active_unexpired_period() {
        let mut session = json!({"id":"cs_test_1","livemode":false,"payment_status":"paid","status":"complete",
            "metadata":{"plan":"storyteller"},"client_reference_id":"4","currency":"php","amount_total":14900,
            "mode":"subscription","subscription":{"status":"active","items":{"data":[{"current_period_end":200}]}}});
        assert!(
            matches!(verified_plan(&session,4,"cs_test_1",100),Ok((name,Some(200))) if name=="storyteller")
        );
        assert!(verified_plan(&session, 4, "cs_test_1", 200).is_err());
        session["subscription"]["status"] = json!("canceled");
        assert!(verified_plan(&session, 4, "cs_test_1", 100).is_err());
    }
}

pub async fn portal(State(app): State<App>, headers: HeaderMap) -> Result<Json<Value>> {
    let customer=app.query(move|db|{
        let user=auth::owner(db,&headers)?;
        db.query_row("SELECT customer FROM editions WHERE author=? AND source='stripe-test' AND customer IS NOT NULL",[user],|r|r.get::<_,String>(0)).optional()?.ok_or_else(unavailable)
    }).await?;
    let return_url = format!("{}/profile?tab=usage", origin());
    let result = stripe(
        "billing_portal/sessions",
        Some(&[("customer", &customer), ("return_url", &return_url)]),
    )
    .await?;
    Ok(Json(
        json!({"url":result["url"].as_str().filter(|s|s.starts_with("https://billing.stripe.com/")).ok_or_else(unavailable)?}),
    ))
}
