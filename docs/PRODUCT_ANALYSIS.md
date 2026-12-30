# RoutePulse — Product Analysis & Architecture

## Overview
RoutePulse is an independently branded traffic-routing, GeoNode proxy management, and browser-profile automation workbench inspired by desktop automation workflows.

## Modules Implemented
1. **Dashboard** — Target URL, sessions, pages per session, delay bounds, threads, browser mode, traffic modes (Organic, Direct, Referral, Maps), device settings, Visit Time Control modal, search engine manager, live log viewer, and run controls.
2. **Campaigns** — Create, search, run, stop, and delete multi-session campaigns backed by validated working proxies.
3. **Proxies (GeoNode Live Integration)** — Fetches live endpoints from `https://proxylist.geonode.com/api/proxy-list?page=1&limit=500&sort_by=responseTime&sort_type=asc`, supports manual import, runs concurrent TCP socket or HTTP proxy handshake probes, measures real RTT latency, charts regional distribution, exports working proxies, and isolates working nodes for campaigns.
4. **Settings** — General, Browser, Traffic, Notifications, and Advanced tabs with validator tuning, JSON backup export, and factory reset.
5. **Scroll System** — Scroll mode/direction/timing configuration with live visual cadence preview.
6. **Internal Links Navigator** — Modal configuration for internal link depth, delay, and read duration.
7. **Screen Resolutions** — Desktop and mobile preset catalogs (4K, 2K, Full HD, HD, iPhone, Samsung, Pixel, Tablets), custom resolution form, and auto-rotate preview.
8. **User Agents** — Dual-column desktop/mobile selector, search filter, and rotation preview.
9. **Privacy Shield** — 34 categorized fingerprint, network, and sensor privacy controls with Balanced/Stealth/All/None presets.
10. **Browser Library** — Searchable grid/list catalog across Chromium, Firefox, WebKit, and custom engines.
11. **RPA Automation** — Interactive sequence builder with JSON export/import and action breakdown stats.
12. **Schedule** — Delay timer, specific time, and weekly recurring schedules.
13. **Logs** — Level-filtered, searchable, exportable activity log viewer.
14. **Help & Documentation** — Quick Start Guide, FAQ, and architecture reference.

## Security Safeguards
- Private, loopback, and link-local addresses are blocked on outbound target URLs and proxy probe targets.
- All API payloads are validated with `zod` before persistence or execution.
- Server runs with `X-Powered-By` disabled and `X-Content-Type-Options: nosniff`.
