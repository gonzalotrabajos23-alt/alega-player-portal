-- Escrituras atómicas compatibles con Firestore para el Ordenador Central.
-- Aplicar manualmente tras revisar en un entorno de desarrollo. No ejecutar desde el frontend.
-- Las funciones son SECURITY INVOKER: RLS de public.docs sigue siendo la autoridad.

begin;

create or replace function public.alega_jsonb_deep_merge(p_target jsonb, p_patch jsonb)
returns jsonb
language plpgsql
immutable
security invoker
set search_path = ''
as $$
declare
  v_result jsonb := case when jsonb_typeof(p_target) = 'object' then p_target else '{}'::jsonb end;
  v_key text;
  v_value jsonb;
begin
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'El patch debe ser un objeto JSON.';
  end if;
  for v_key, v_value in select key, value from jsonb_each(p_patch)
  loop
    if jsonb_typeof(v_value) = 'object'
       and coalesce(jsonb_typeof(v_result -> v_key), '') = 'object' then
      v_result := jsonb_set(
        v_result,
        array[v_key],
        public.alega_jsonb_deep_merge(v_result -> v_key, v_value),
        true
      );
    else
      v_result := v_result || jsonb_build_object(v_key, v_value);
    end if;
  end loop;
  return v_result;
end;
$$;

create or replace function public.alega_docs_set_merge(
  p_coleccion text,
  p_id text,
  p_patch jsonb
)
returns public.docs
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_row public.docs;
begin
  if p_coleccion is null or p_coleccion not in ('jugadores','ejercicios','hojas','modelos','cal','pista')
     or p_id is null or btrim(p_id) = ''
     or p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'Colección, ID o patch no válido.';
  end if;

  insert into public.docs (coleccion, id, data, updated_at)
  values (p_coleccion, p_id, p_patch, now())
  on conflict (coleccion, id) do update
    set data = public.alega_jsonb_deep_merge(public.docs.data, excluded.data),
        updated_at = now()
  returning * into v_row;
  return v_row;
end;
$$;

create or replace function public.alega_docs_update(
  p_coleccion text,
  p_id text,
  p_patch jsonb
)
returns public.docs
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_row public.docs;
begin
  if p_coleccion is null or p_coleccion not in ('jugadores','ejercicios','hojas','modelos','cal','pista')
     or p_id is null or btrim(p_id) = ''
     or p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'Colección, ID o patch no válido.';
  end if;

  update public.docs
     set data = public.docs.data || p_patch,
         updated_at = now()
   where coleccion = p_coleccion and id = p_id
   returning * into v_row;
  if not found then
    raise exception 'No existe el documento %/%', p_coleccion, p_id;
  end if;
  return v_row;
end;
$$;

revoke all on function public.alega_jsonb_deep_merge(jsonb,jsonb) from public, anon, authenticated;
revoke all on function public.alega_docs_set_merge(text,text,jsonb) from public, anon;
revoke all on function public.alega_docs_update(text,text,jsonb) from public, anon;
grant execute on function public.alega_jsonb_deep_merge(jsonb,jsonb) to authenticated;
grant execute on function public.alega_docs_set_merge(text,text,jsonb) to authenticated;
grant execute on function public.alega_docs_update(text,text,jsonb) to authenticated;

commit;
