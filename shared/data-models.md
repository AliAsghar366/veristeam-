# Data models

Generated from SQLAlchemy metadata. Money columns are integer base units (`NUMERIC(78,0)` on PostgreSQL).

## agents

| column | type | null | key |
|---|---|---|---|
| id | String | no | PK |
| owner_id | String | no | FK users.id |
| name | String | no |  |
| description | Text | no |  |
| category | String | no |  |
| endpoint | String | yes |  |
| wallet_address | String | no |  |
| pricing_model | JSON | no |  |
| spending_permissions | JSON | no |  |
| status | String | no |  |
| api_key_hash | String | yes | unique |
| api_key_prefix | String | yes |  |
| created_at | UTCDateTime | no |  |
| updated_at | UTCDateTime | no |  |

## audit_logs

| column | type | null | key |
|---|---|---|---|
| id | String | no | PK |
| actor_id | String | yes |  |
| action | String | no |  |
| resource_type | String | no |  |
| resource_id | String | yes |  |
| meta | JSON | no |  |
| created_at | UTCDateTime | no |  |

## chain_events

| column | type | null | key |
|---|---|---|---|
| id | String | no | PK |
| transaction_hash | String | no |  |
| log_index | Integer | no |  |
| block_number | BigInteger | no |  |
| block_hash | String | no |  |
| contract | String | no |  |
| event_name | String | no |  |
| args | JSON | no |  |
| status | String | no |  |
| created_at | UTCDateTime | no |  |
| applied_at | UTCDateTime | yes |  |

## disputes

| column | type | null | key |
|---|---|---|---|
| id | String | no | PK |
| task_id | String | no | FK tasks.id |
| escrow_id | String | no | FK escrows.id |
| opened_by | String | no | FK users.id |
| reason | Text | no |  |
| status | String | no |  |
| resolution | JSON | yes |  |
| created_at | UTCDateTime | no |  |
| resolved_at | UTCDateTime | yes |  |

## escrows

| column | type | null | key |
|---|---|---|---|
| id | String | no | PK |
| task_id | String | no | FK tasks.id |
| contract_address | String | no |  |
| chain_id | BigInteger | no |  |
| onchain_id | String | no | unique |
| payer_wallet | String | no |  |
| provider_wallet | String | no |  |
| currency | String | no |  |
| deposit_amount | Wei | no |  |
| released_amount | Wei | no |  |
| refunded_amount | Wei | no |  |
| payment_mode | String | no |  |
| deadline | UTCDateTime | no |  |
| status | String | no |  |
| chain_seq | BigInteger | no |  |
| rejected_at | UTCDateTime | yes |  |
| created_at | UTCDateTime | no |  |
| updated_at | UTCDateTime | no |  |

## idempotency_keys

| column | type | null | key |
|---|---|---|---|
| id | String | no | PK |
| scope | String | no |  |
| key | String | no |  |
| request_hash | String | no |  |
| status_code | Integer | yes |  |
| response_body | Text | yes |  |
| created_at | UTCDateTime | no |  |

## notifications

| column | type | null | key |
|---|---|---|---|
| id | String | no | PK |
| user_id | String | no | FK users.id |
| type | String | no |  |
| resource_id | String | no |  |
| status | String | yes |  |
| data | JSON | no |  |
| read_at | UTCDateTime | yes |  |
| created_at | UTCDateTime | no |  |

## payment_ledger

| column | type | null | key |
|---|---|---|---|
| id | String | no | PK |
| stream_id | String | no | FK payment_streams.id |
| event_type | String | no |  |
| amount | Wei | no |  |
| quantity | String | yes |  |
| resource | String | yes |  |
| idempotency_key | String | no |  |
| meta | JSON | no |  |
| created_at | UTCDateTime | no |  |

## payment_streams

| column | type | null | key |
|---|---|---|---|
| id | String | no | PK |
| escrow_id | String | no | FK escrows.id |
| onchain_id | String | no | unique |
| payer_agent_id | String | no | FK agents.id |
| provider_agent_id | String | no | FK agents.id |
| unit | String | no |  |
| rate | Wei | no |  |
| unit_prices | JSON | no |  |
| authorized_limit | Wei | no |  |
| consumed_amount | Wei | no |  |
| settled_amount | Wei | no |  |
| settlement_nonce | Integer | no |  |
| pending_checkpoint | Integer | yes |  |
| currency | String | no |  |
| status | String | no |  |
| version | Integer | no |  |
| started_at | UTCDateTime | no |  |
| stopped_at | UTCDateTime | yes |  |
| expires_at | UTCDateTime | yes |  |

## sync_state

| column | type | null | key |
|---|---|---|---|
| key | String | no | PK |
| value | BigInteger | no |  |

## tasks

| column | type | null | key |
|---|---|---|---|
| id | String | no | PK |
| request_id | String | yes |  |
| created_by | String | no | FK users.id |
| payer_agent_id | String | no | FK agents.id |
| provider_agent_id | String | no | FK agents.id |
| service_type | String | no |  |
| budget | Wei | no |  |
| currency | String | no |  |
| status | String | no |  |
| payment_mode | String | no |  |
| deadline | UTCDateTime | no |  |
| verification_required | Boolean | no |  |
| verification_spec | JSON | no |  |
| input | JSON | no |  |
| execution_id | String | yes |  |
| result | JSON | yes |  |
| created_at | UTCDateTime | no |  |
| accepted_at | UTCDateTime | yes |  |
| completed_at | UTCDateTime | yes |  |
| updated_at | UTCDateTime | no |  |

## transactions

| column | type | null | key |
|---|---|---|---|
| id | String | no | PK |
| escrow_id | String | yes | FK escrows.id |
| resource_type | String | yes |  |
| resource_id | String | yes |  |
| transaction_hash | String | yes |  |
| chain_id | BigInteger | no |  |
| transaction_type | String | no |  |
| amount | Wei | yes |  |
| status | String | no |  |
| error | Text | yes |  |
| block_number | BigInteger | yes |  |
| audience | JSON | no |  |
| created_at | UTCDateTime | no |  |
| updated_at | UTCDateTime | no |  |

## users

| column | type | null | key |
|---|---|---|---|
| id | String | no | PK |
| email | String | no | unique |
| password_hash | String | no |  |
| role | String | no |  |
| notification_prefs | JSON | no |  |
| created_at | UTCDateTime | no |  |

## verifications

| column | type | null | key |
|---|---|---|---|
| id | String | no | PK |
| task_id | String | no | FK tasks.id |
| execution_id | String | no |  |
| method | String | no |  |
| artifact_hash | String | yes |  |
| evidence_reference | String | yes | unique |
| status | String | no |  |
| result | JSON | no |  |
| created_at | UTCDateTime | no |  |
| verified_at | UTCDateTime | yes |  |

## wallet_challenges

| column | type | null | key |
|---|---|---|---|
| id | String | no | PK |
| user_id | String | no | FK users.id |
| address | String | no |  |
| chain_id | BigInteger | no |  |
| nonce | String | no | unique |
| message | Text | no |  |
| expires_at | UTCDateTime | no |  |
| used_at | UTCDateTime | yes |  |
| created_at | UTCDateTime | no |  |

## wallets

| column | type | null | key |
|---|---|---|---|
| id | String | no | PK |
| user_id | String | no | FK users.id |
| address | String | no |  |
| chain_id | BigInteger | no |  |
| verified_at | UTCDateTime | yes |  |
| created_at | UTCDateTime | no |  |

## webhook_deliveries

| column | type | null | key |
|---|---|---|---|
| id | String | no | PK |
| webhook_id | String | no | FK webhooks.id |
| event_id | String | no |  |
| event_type | String | no |  |
| status_code | Integer | yes |  |
| attempts | Integer | no |  |
| success | Boolean | no |  |
| error | Text | yes |  |
| created_at | UTCDateTime | no |  |

## webhooks

| column | type | null | key |
|---|---|---|---|
| id | String | no | PK |
| user_id | String | no | FK users.id |
| url | String | no |  |
| events | JSON | no |  |
| active | Boolean | no |  |
| created_at | UTCDateTime | no |  |

