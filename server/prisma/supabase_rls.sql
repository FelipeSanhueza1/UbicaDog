-- ==============================================================================
-- UbicaDog — Endurecimiento RLS (Row Level Security) para Supabase PostgreSQL
-- Ejecutar en Supabase → SQL Editor una sola vez antes de abrir la app al público.
--
-- Efecto:
--   • Bloquea por defecto cualquier lectura/escritura directa a través de la API
--     pública REST (PostgREST / anon key) sobre todas las tablas de la app.
--   • El backend oficial de UbicaDog (Express + Prisma usando la conexión postgres)
--     sigue operando normalmente con total control de autenticación JWT y roles.
-- ==============================================================================

ALTER TABLE IF EXISTS public."User" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public."Subscription" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public."Pet" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public."Sighting" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public."Veterinary" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public."PetStore" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public."PushSubscription" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public."SystemConfig" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public."PaymentOrder" ENABLE ROW LEVEL SECURITY;

-- Revocar privilegios públicos residuales sobre el esquema public para roles de PostgREST
REVOKE ALL ON TABLE public."User" FROM anon, authenticated;
REVOKE ALL ON TABLE public."Subscription" FROM anon, authenticated;
REVOKE ALL ON TABLE public."Pet" FROM anon, authenticated;
REVOKE ALL ON TABLE public."Sighting" FROM anon, authenticated;
REVOKE ALL ON TABLE public."Veterinary" FROM anon, authenticated;
REVOKE ALL ON TABLE public."PetStore" FROM anon, authenticated;
REVOKE ALL ON TABLE public."PushSubscription" FROM anon, authenticated;
REVOKE ALL ON TABLE public."SystemConfig" FROM anon, authenticated;
REVOKE ALL ON TABLE public."PaymentOrder" FROM anon, authenticated;
