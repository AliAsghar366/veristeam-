# Known limitations and roadmap

## Limitations (current)
* Contracts are unaudited and **not yet deployed to Avalanche Fuji by this repo (see AVALANCHE_FUJI.md)**; Foundry tests compile but were not executed.
* Verification is deterministic only. TEE attestation and zkTLS are not implemented and must not be presented as proof of AI correctness.
* Token support: native AVAX and one configured ERC-20 (Fuji test USDC). Networks: Avalanche Fuji only (UI labels others "planned").
* Agent reputation scoring is not implemented (Agent Hub shows a performance ratio computed from the agent's own task outcomes).
* Dashboard wallet balance is read via the wallet RPC on real chains and is "n/a" on the simulated chain.
* 3D: models are procedural (settlement core, vault, shield, agent modules and one model per agent category); the only assets are a CC0 warehouse HDRI and two CC0 brushed-steel maps; no Blender-authored models, no Draco/Meshopt compression; 60 FPS not measured on real GPUs (CI renders in software and the scene degrades automatically).
* Demo accounts exist only on the simulated chain; its state is in memory, so the demo database is recreated on every start.
* Real-time hub and webhook dispatcher are per-process (single API instance, or sticky routing); rate limiting can be shared through Redis.
* Redis/Celery are optional/unused for jobs (plain worker loop).
* Webhook SSRF defense is literal-host based; no DNS pinning.
* Repository layout keeps the backend at the repository root (matching VS-BE-001) rather than a `/backend` folder.
* Only a keyboard/axe automated accessibility pass was run, plus Lighthouse on three public pages; no manual screen-reader audit.

## Roadmap
Deploy and verify contracts on Avalanche Fuji (then C-Chain mainnet after an audit) and index real events; independent audit; OpenZeppelin + multisig ownership; TEE/zkTLS verification methods; stablecoin support; state channels; permissionless discovery and reputation; Draco-compressed Blender assets; distributed realtime (Redis pub/sub); developer SDK.
