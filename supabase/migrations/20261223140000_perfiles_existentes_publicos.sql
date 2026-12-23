-- Los perfiles que ya existían pasan a ser públicos, como los nuevos (Talento para todos).
--
-- «Solo empresas registradas» era el valor por defecto de la base, no una elección de cada persona: la base no
-- guarda quién lo eligió y quién lo dejó como venía. Decisión del dueño (2026-12-23): pasarlos a públicos, sin aviso,
-- para que Talento no arranque vacío; cada persona puede volver a elegir «solo empresas» desde su perfil.
--
-- Solo se tocan los que están en «companies_only»: los «public» ya están, y los «hidden» (solo las empresas donde
-- se postuló) sí fueron una decisión expresa y se respetan. Quedan afuera las altas sin terminar (un perfil a medio
-- crear no se muestra) y las cuentas suspendidas.
--
-- Se apaga el trigger que renueva updated_at: Talento ordena por actividad reciente (updated_at) y una actualización
-- masiva lo pisaría para todos, dejando el orden sin sentido.
alter table public.candidates disable trigger candidates_updated_at;

update public.candidates c
   set visibility = 'public'
  from public.profiles p
 where p.id = c.user_id
   and p.suspended_at is null
   and c.visibility = 'companies_only'
   and c.setup_completed_at is not null;

alter table public.candidates enable trigger candidates_updated_at;
