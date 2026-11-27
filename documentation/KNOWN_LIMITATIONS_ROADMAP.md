# Known limitations and roadmap

## Limitations (current)
* Contracts are unaudited and **not deployed to Base Sepolia by this repo**; Foundry tests compile but were not executed.
* Verification is deterministic only. TEE attestation and zkTLS are not implemented and must not be presented as proof of AI correctness.
* Token support: ETH only. Networks: Base Sepolia only (UI labels others "planned").
* Agent reputation scoring is not implemented (Agent Hub shows a performance ratio computed from the agent's own task outcomes).
* Dashboard wallet balance is read via the wallet RPC on real chains and is "n/a" on the simulated chain.
* 3D: procedural + two CC0 assets; no Blender-authored models, no Draco/Meshopt compression; 60 FPS not measured on real GPUs (CI renders in software and the scene degrades automatically).
* Real-time hub and webhook dispatcher are per-process (single API instance, or sticky routing); rate limiting can be shared through Redis.
* Redis/Celery are optional/unused for jobs (plain worker loop).
* Webhook SSRF defense is literal-host based; no DNS pinning.
* Repository layout keeps the backend at the repository root (matching VS-BE-001) rather than a `/backend` folder.
* Only a keyboard/axe automated accessibility pass was run, plus Lighthouse on three public pages; no manual screen-reader audit.

## Roadmap
Deploy and verify contracts on Base Sepolia and index real events; independent audit; OpenZeppelin + multisig ownership; TEE/zkTLS verification methods; stablecoin support; state channels; permissionless discovery and reputation; Draco-compressed Blender assets; distributed realtime (Redis pub/sub); developer SDK.
