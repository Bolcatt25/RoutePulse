# RoutePulse RPA Automation Engine

## Overview
The RPA Automation module provides a drag-and-drop **Process Builder** backed by a real server-side **Playwright** execution engine (`server/rpaEngine.ts`). Workflows reuse existing persistent browser profiles managed under **Browsers** (`server/browserEngine.ts`).

## Operation Categories (`shared/rpaCatalog.ts`)
1. **Web actions**: New tab, Close tab, Close other tabs, Switch tabs, Access website, Refresh webpage, Go back, Screenshot, Hover, Drop-down, Focus, Click, Input, Scroll, Input file, Execute JavaScript.
2. **Keyboard actions**: Keys, Key combination.
3. **Waits**: Time, Element appears, Request to finish.
4. **Get data**: URL, Clipboard content, Element, Focused element, Save to TXT, Save to Excel (CSV), Download file, Import data from Excel (CSV), Import data from TXT, Email, Verification code, Listen for requests, Listen for responses, Stop listening for requests, Get page cookie, Clear page cookie.
5. **Data processing**: Extract from txt, Convert to JSON, Extract field, Random extraction.
6. **Profile information**: Update profile remark, Update profile tag.
7. **Process management**: New browser, Run an existing process, Statement if, For loop elements, For loop times, For loop data, While loop, Exit loop, Quit browser.
8. **Third-party tools**: 2Captcha, Google Sheet, OpenAI *(honestly marked as `config-required` until authorized server environment variables are configured).*

## Variable Interpolation
Steps that support `outputVar` store their extracted result in the runtime variable map. Subsequent step fields can reference saved values using `{{variable_name}}`. Built-in loop variables include `{{loop_index}}`, `{{loop_count}}`, and `{{loop_item}}`.

## API Endpoints
- `GET /api/rpa/groups` — list workflow groups.
- `POST /api/rpa/groups` — create a workflow group.
- `DELETE /api/rpa/groups/:name` — remove a group and move members to `Ungrouped`.
- `POST /api/rpa` — create a workflow process.
- `PUT /api/rpa/:id` — update an existing workflow process.
- `DELETE /api/rpa/:id` — delete a workflow process.
- `POST /api/rpa/run` — run a workflow live against a selected browser profile and return structured debug results, extracted variables, screenshots, and export files.
- `GET /api/rpa/run/status` — inspect active and recent debug runs.
- `POST /api/rpa/run/stop` — request cancellation of an active run.

## Runtime Guards
- URL navigation validates public `http:` / `https:` destinations and blocks loopback/private network ranges.
- File reads (`input_file`, `import_txt`, `import_excel`) are confined strictly to `data/uploads/`.
- File exports (`save_txt`, `save_excel`, `download_file`) are confined strictly to `data/exports/`.
- Loops, waits, retries, sub-process recursion, and total executed steps are strictly bounded to prevent runaway runs.
- Page JavaScript runs strictly inside the isolated browser tab context, never on the Node.js host.
