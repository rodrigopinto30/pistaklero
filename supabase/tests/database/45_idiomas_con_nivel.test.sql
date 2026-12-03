begin;
\ir ../support/helpers.inc

select plan(7);

select is(public.languages_valid('[]'), true, 'sin idiomas vale');
select is(public.languages_valid('[{"code": "en", "level": "native"}, {"code": "pt", "level": null}]'), true, 'idiomas con y sin nivel');
select is(public.languages_valid('[{"code": "en", "level": "fluido"}]'), false, 'un nivel inventado no');
select is(public.languages_valid('[{"code": "en", "level": null}, {"code": "en", "level": "native"}]'), false, 'el mismo idioma dos veces no');
select is(public.languages_valid('[{"code": "EN<script>", "level": null}]'), false, 'un código raro no');
select is(public.languages_valid('[{"code": "en", "level": null, "extra": 1}]'), false, 'campos de más no');

select tests.create_user('idiomas@pgtap.test') as u \gset
select tests.authenticate_as(:'u');
select public.onboard_candidate('Ida', '', 'Idiomas', '', 'es');
select throws_ok(
  $$update public.candidates set languages = '[{"code": "en", "level": "fluido"}]' where user_id = auth.uid()$$,
  '23514', null, 'la base rechaza idiomas inválidos aunque se salteen la app'
);
reset role;

select * from finish();
rollback;
