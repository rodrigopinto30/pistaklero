begin;
\ir ../support/helpers.inc

select plan(5);

select tests.create_user('clave@pgtap.test') as u \gset
update auth.users set encrypted_password = extensions.crypt('Clave-segura-2026', extensions.gen_salt('bf')) where id = :'u';
select tests.create_user('sinclave@pgtap.test') as nopass \gset
update auth.users set encrypted_password = '' where id = :'nopass';

select is(public.check_user_password(:'u', 'Clave-segura-2026'), 'ok', 'la contraseña correcta da ok');
select is(public.check_user_password(:'u', 'otra'), 'wrong', 'una incorrecta da wrong');
select is(public.check_user_password(:'nopass', 'lo-que-sea'), 'none', 'sin contraseña da none');

-- Solo el servidor (service_role) la puede usar: desde el navegador no sirve para adivinar contraseñas.
select is(has_function_privilege('authenticated', 'public.check_user_password(uuid, text)', 'execute'), false, 'authenticated no la ejecuta');
select is(has_function_privilege('anon', 'public.check_user_password(uuid, text)', 'execute'), false, 'anon no la ejecuta');

select * from finish();
rollback;
