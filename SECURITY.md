# Seguridad

## Reportar una vulnerabilidad

Por favor **no abras un issue público**. Usa [«Report a vulnerability»](../../security/advisories/new)
(GitHub Security Advisories) en este repositorio. Responderé lo antes posible y, una vez
corregido, se publicará el aviso con el crédito correspondiente.

## Qué incluye la app

- Contraseñas con PBKDF2-SHA256 (200 000 iteraciones). En la base de datos los tokens de sesión
  se guardan solo como hash SHA-256.
- Sesiones que caducan por inactividad. Cada persona puede revisar y cerrar sus sesiones y
  dispositivos desde *Ajustes*.
- Límite de intentos de inicio de sesión por IP y por cuenta.
- Cabeceras de seguridad: CSP estricta, HSTS (con HTTPS), `X-Frame-Options: DENY` y `nosniff`.
- Datos aislados por espacio: cada consulta se filtra por el espacio de la sesión.
- Imagen Docker sin root, con sistema de archivos de solo lectura, sin capacidades extra
  (`cap_drop: ALL`) y con certificado de procedencia (SLSA) y SBOM.

## Recomendaciones al publicarla

Revisa la lista «Antes de abrirla a internet» del [README](README.md#antes-de-abrirla-a-internet).
