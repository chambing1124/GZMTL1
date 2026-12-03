# 内容数据格式（data/content/）

内容的单一来源。后端读取它提供接口，前端离线时读取 `web/public/content/` 中的同步副本。
坐标：与 `data/tiles/<KEY>.json` 一致，单位米，`x` 向东、`y` 向北，原点为该站 OSM 车站节点。`heading`：罗盘角度，0 = 正北，顺时针为正（90 = 正东）。
双语文本 `L10n = {"zh": string, "en": string}`。

## line.json

```json
{
  "id": "L1",
  "name": {"zh": "广州地铁1号线", "en": "Guangzhou Metro Line 1"},
  "colour": "#F3D03E",
  "opened": "1997-06-28",
  "stations": [
    {"key": "XL", "name": L10n, "order": 0, "explorable": true, "level": "ground", "transfers": ["GF", "10"], "xy": [-3297.08, -6589.15]}
  ],
  "segments": [
    {"from": "XL", "to": "KK", "km": 1.6, "runSec": 150, "surface": "ground" | "tunnel" | "portal"}
  ],
  "memories": [
    {"id": "M01", "year": "1997", "title": L10n, "body": L10n, "segment": "XL-KK"}
  ]
}
```
`stations` 为 1 号线全部 16 站（西塱 → 广州东站），`key` 唯一；`explorable` 站必须在 `stations/` 下有同名文件。`segments` 为相邻站（`order` 相邻）各一条。`xy` 为相对公园前站的走廊坐标（米）。

## stations/<KEY>.json

```json
{
  "key": "DSK",
  "name": L10n,
  "level": "underground" | "ground" | "elevated",
  "platformType": "island" | "side",
  "transfers": ["6"],
  "intro": L10n,
  "story": {"title": L10n, "body": L10n},
  "tile": "DSK",
  "exits": [
    {"ref": "B", "status": "open" | "closed" | "under_construction" | "planned",
     "leadsTo": L10n, "scene": true,
     "spawn": {"x": 12.3, "y": -40.1, "heading": 135},
     "osm": [x, y] | null}
  ],
  "infoPoints": [
    {"id": "DSK-I1", "title": L10n, "body": L10n, "era": "1920s", "x": 0, "y": 0, "anchor": L10n}
  ],
  "checkinSpots": [
    {"id": "DSK-CK1", "name": L10n, "x": 0, "y": 0, "radius": 15,
     "stamp": {"motif": L10n, "colour": "#B5473A"}}
  ],
  "landmarks": [
    {"id": "DSK-L1", "name": L10n, "x": 0, "y": 0, "built": "1922", "kind": "villa", "visual": "...建模说明..."}
  ],
  "shops": [
    {"id": "DSK-S1", "name": L10n, "category": L10n, "x": 0, "y": 0, "heading": 90,
     "facade": "brick" | "lingnan" | "arcade" | "modern",
     "realAddress": L10n, "source": "https://...", "products": ["DSK-P1", "DSK-P2"]}
  ],
  "sources": ["https://..."]
}
```
约束：`exits[].ref` 在站内唯一（大写字母+数字）；每站至少 1 个 `status=open && scene=true` 的出口且其有 `spawn`；所有 id 全局唯一；`shops[].products` 引用的 id 必须存在于 commerce.json。

## commerce.json

```json
{
  "disclosure": L10n,
  "currencyRates": {"CNY": 1, "USD": 0.14, "EUR": 0.13, "HKD": 1.09},
  "products": [
    {"id": "DSK-P1", "shopId": "DSK-S1", "name": L10n, "desc": L10n,
     "price": {"amount": 88, "currency": "CNY"},
     "images": ["/assets/products/DSK-P1.jpg"], "tags": ["tea"],
     "status": "placeholder", "links": {"cn": null, "global": null}}
  ]
}
```
`links` 为真实购买链接（用户后续提供）；为 null 时前端显示“链接即将上线”。
