# Kiretsu 亀裂

**Build it up. Break it apart.** A sister game to KikkōGo, played with the same 28 hexagons (14 White, 14 Black).

[▶ Play in your browser](https://georgeyanceyjr-hash.github.io/KikkoGo/kiretsu/)

## Rules

**Building.** White places one piece to start. Then take turns placing a piece anywhere touching the group, until all 28 are down.

**Splitting.** White starts. On your turn, remove one of your own pieces. If the group breaks apart, every part except the biggest is removed, whatever its colours. If the biggest parts are the same size, you choose which one stays.

**Winning.** When only one colour is left, that colour wins.

*Kiretsu* (亀裂) is Japanese for "crack" or "fissure", written with the same 亀 (tortoise) as KikkōGo's 亀甲. The theme is basalt: lava cools and cracks into hexagonal columns.

The bot is in [`engine.js`](engine.js): alpha-beta search over material, plain JavaScript.
