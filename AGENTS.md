# AGENTS.md - odg_editor

## What this is

A web-based editor for ODG (OpenDocument Graphics) XML files. Express 5 backend serves a vanilla JS frontend. Parses `content.xml` (or user-specified file), exposes a tree API, and saves with automatic `.bak` backup.

## Run

```bash
node server.js          # starts on http://localhost:3000, auto-loads ./content.xml
PORT=8080 node server.js  # custom port
```

No test suite, no lint, no typecheck, no build step.

## Architecture

```
server.js               Express API + static file serving
lib/xml-parser.js       fast-xml-parser with preserveOrder: true
lib/node-utils.js       buildTree(), parseUnit(), formatUnit()
lib/xml-writer.js       saveXML() - always creates .bak before write
lib/template-scanner.js scans for {{var}} placeholders in text:span/text:p
public/                 Vanilla JS frontend (no framework, no bundler)
content.xml             Working ODG file
```

## Critical conventions

- **fast-xml-parser preserveOrder mode**: All XML is parsed with `preserveOrder: true`. Node structure uses arrays, not objects. Every node has a `:@` key for attributes prefixed with `@_`.
- **Node path format**: `tagName[index]/tagName[index]` (e.g. `office:document-content[0]/office:body[0]/draw:page[0]`). Index is per-tag, not global sibling index. This is used in ALL API params.
- **Tag detection pattern**: `Object.keys(node).find(k => k !== ':@' && !k.startsWith('@_'))` - used everywhere to find the tag name key.
- **Text extraction**: Text lives in `node[tag]` array as either raw strings or `{ '#text': '...' }` objects.
- **Attribute storage**: `node[':@']` contains `@_attrName: value` pairs. Setting attributes: `node[':@']['@_key'] = value`.
- **Save always backs up**: `saveXML()` copies existing file to `filePath.bak` before overwriting.
- **Template variables**: `{{variableName}}` syntax in text:span and text:p nodes. Scanner also detects broken vars split across child nodes.
- **ODG namespaces**: Tags use OpenDocument namespace prefixes: `office:`, `draw:`, `text:`, `svg:`, `style:`, `xlink:`, `fo:`, `table:`.

## API endpoints

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/xml/load?path=` | Load XML file (defaults to `content.xml`) |
| GET | `/api/xml/tree` | Full tree structure |
| GET | `/api/xml/node?path=` | Single node details |
| PUT | `/api/xml/node` | Update node attributes/text |
| POST | `/api/xml/merge-children` | Merge same-tag children text |
| GET | `/api/xml/search?query=&tag=` | Text search with optional tag filter |
| GET | `/api/xml/filter-multi-span?minSpans=` | Find text:p with N+ text:span children |
| GET | `/api/xml/raw` | Raw XML content |
| GET | `/api/templates` | Scan for {{var}} placeholders |
| PUT | `/api/templates` | Apply template variable values |
| POST | `/api/xml/save` | Write changes to file |

## Frontend

Vanilla JS with no build. Scripts loaded in order in `index.html`:
1. `utils.js` - DOM helpers
2. `api.js` - fetch wrappers for all endpoints
3. `tree-view.js` - sidebar tree rendering
4. `property-panel.js` - node attribute/text editor
5. `template-editor.js` - {{var}} panel
6. `app.js` - initialization and event wiring

## Gotchas

- **No persistence between restarts**: Server holds parsed data in memory. Restarting reloads from disk.
- **Path escaping**: Node paths with special chars in tag names (like `xlink:href`) are used as-is in paths - no URL encoding needed for the path segment itself, but the API param must be URL-encoded.
- **fast-xml-parser v5**: Uses `XMLParser` and `XMLBuilder` from `fast-xml-parser` (v5 API). Import is `require('fast-xml-parser')`.
- **express v5**: Uses Express 5 (`express@^5.2.1`). Route params and error handling may differ from Express 4.
- **content.xml.bak**: This file is auto-generated on save. Don't edit it manually.
