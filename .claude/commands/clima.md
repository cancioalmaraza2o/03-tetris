---
description: Consulta el clima local (Warnes, Santa Cruz, Bolivia) vía wttr.in
argument-hint: [ciudad opcional]
---

Consulta el clima usando `wttr.in` (gratis, sin API key).

Ciudad: usa `$ARGUMENTS` si el usuario indicó una; si está vacío, usa **Warnes** (Warnes, Santa Cruz, Bolivia).

Ejecuta:

```bash
curl -s "wttr.in/Warnes?lang=es&m&0"
```

Reemplaza `Warnes` por la ciudad de `$ARGUMENTS` si se proporcionó. Luego resume el resultado al usuario en español de forma concisa (condición, temperatura, sensación térmica y viento).
