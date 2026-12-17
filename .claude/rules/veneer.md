---
paths: ["hooks/**"]
---

## Veneer
- Veneer parts are used as they are, through their props. Never edit `hooks/kit` or work around a part with a hack. A need a part does not meet is a request to the Veneer session.
- Veneer draws every UI part and the plugin supplies data and props. A part the design needs and Veneer lacks is requested from the Veneer session, never drawn in the plugin.
