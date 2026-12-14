# Rifa Navideña 2026 — Grand Old Parr 12 Años

Sitio web adaptable con selección de 2 números por boleto, reservas temporales de 10 minutos, órdenes compartidas en Supabase, confirmación manual de pagos y panel privado.

## Antes de publicar

Este proyecto contiene el sitio y el esquema de base de datos, pero no queda conectado ni publicado automáticamente: hacen falta crear la cuenta/proyecto Supabase y configurar las credenciales.

### 1. Crear la base de datos compartida
1. Entra a https://supabase.com/ y crea un proyecto gratuito.
2. Abre **SQL Editor** en el proyecto.
3. Copia y ejecuta todo el contenido de `supabase.sql`.
4. En **Project Settings > API**, copia el Project URL y la clave `anon`/publishable.

### 2. Configurar el sitio
Abre `config.js` y reemplaza:
- `SUPABASE_URL`: URL del proyecto.
- `SUPABASE_ANON_KEY`: clave pública anon/publishable.
- `WHATSAPP_NUMBER`: ya está configurado para 0992095271 en Ecuador (`593992095271`).

La clave `anon` es pública por diseño. Nunca coloques la `service_role` en el navegador.

### 3. Crear el administrador
1. En Supabase entra a **Authentication > Users** y crea el usuario con el correo **freddybarce@gmail.com** y una contraseña segura.
2. Copia el UUID de ese usuario.
3. En SQL Editor ejecuta:
   `insert into public.raffle_admins(user_id) values ('PEGA-AQUI-EL-UUID');`
4. Accede desde `admin.html`. No compartas la contraseña.

### 4. Probar
- Abre `index.html` mediante un servidor local o publícalo en un hosting estático.
- Selecciona dos números, registra un comprador y reserva.
- Comprueba que los números cambian a **Reservado** para todos.
- Desde `admin.html`, inicia sesión y confirma el pago. Los números pasan a **Vendidos**.
- Si rechazas la orden o expira el plazo de 10 minutos, los números vuelven a estar disponibles.

## Publicación gratuita
Puedes publicar los archivos estáticos en **Cloudflare Pages** o **Netlify** mediante su plan gratuito. Sube el contenido de esta carpeta (incluida `assets/`) como sitio estático. Mantén `config.js` con las credenciales públicas del proyecto Supabase.

## Reglas incluidas
- Números 0100–2099 (2.000 números).
- Un boleto = exactamente 2 números.
- Precio por boleto: USD 2.
- Hasta 50 boletos por orden.
- Reserva temporal: 10 minutos.
- El pago se confirma manualmente desde el panel de administrador.
- El estado de los números se comparte mediante Supabase Realtime y se refresca periódicamente.

## Consideraciones importantes
- La transferencia se verifica manualmente; el sitio no consulta automáticamente al Banco del Pacífico.
- WhatsApp abre un mensaje preparado. El comprador debe enviarlo y adjuntar el comprobante.
- El nombre del beneficiario de la cuenta bancaria debe ser verificado por el organizador; no se ha inventado.
- Antes de anunciar o vender participaciones, verifica permisos, condiciones y normativa local aplicable para rifas y sorteos.
- La fecha del sorteo y el número de sorteo se muestran según los datos proporcionados por el organizador; confirma que la referencia al sorteo 7481 y su mecánica coincidan con las condiciones oficiales.
