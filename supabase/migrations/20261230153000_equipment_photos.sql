-- One private photo per existing equipment record. No changes to equipment data.
-- The path is based on the internal UUID, not the (possibly duplicate) asset tag.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('patrimonio-fotos','patrimonio-fotos',false,750000,array['image/jpeg']::text[]);

-- Existing equipment RLS applies, including the user's assigned job.
create policy "equipment photos read" on storage.objects for select to authenticated
using (
  bucket_id='patrimonio-fotos'
  and exists(select 1 from public.equipment e
    where storage.objects.name = e.id::text || '/foto.jpg'
      and private.can_read_work(e.current_job_id))
);
create policy "equipment photos insert" on storage.objects for insert to authenticated
with check (
  bucket_id='patrimonio-fotos' and (select private.is_supply())
  and exists(select 1 from public.equipment e
    where storage.objects.name = e.id::text || '/foto.jpg')
);
create policy "equipment photos update" on storage.objects for update to authenticated
using (
  bucket_id='patrimonio-fotos' and (select private.is_supply())
  and exists(select 1 from public.equipment e
    where storage.objects.name = e.id::text || '/foto.jpg')
)
with check (
  bucket_id='patrimonio-fotos' and (select private.is_supply())
  and exists(select 1 from public.equipment e
    where storage.objects.name = e.id::text || '/foto.jpg')
);

-- Defense in depth: unrelated permissive storage policies must not open this bucket.
create policy "equipment photos enforce read" on storage.objects as restrictive for select to authenticated
using (
  bucket_id <> 'patrimonio-fotos'
  or exists(select 1 from public.equipment e
    where storage.objects.name = e.id::text || '/foto.jpg'
      and private.can_read_work(e.current_job_id))
);
create policy "equipment photos enforce insert" on storage.objects as restrictive for insert to authenticated
with check (
  bucket_id <> 'patrimonio-fotos' or (
    (select private.is_supply()) and exists(select 1 from public.equipment e
      where storage.objects.name = e.id::text || '/foto.jpg')
  )
);
create policy "equipment photos enforce update" on storage.objects as restrictive for update to authenticated
using (
  bucket_id <> 'patrimonio-fotos' or (
    (select private.is_supply()) and exists(select 1 from public.equipment e
      where storage.objects.name = e.id::text || '/foto.jpg')
  )
)
with check (
  bucket_id <> 'patrimonio-fotos' or (
    (select private.is_supply()) and exists(select 1 from public.equipment e
      where storage.objects.name = e.id::text || '/foto.jpg')
  )
);
create policy "equipment photos prevent deletion" on storage.objects as restrictive for delete to authenticated
using (bucket_id <> 'patrimonio-fotos');
create policy "equipment photos deny anonymous" on storage.objects as restrictive for all to anon
using (bucket_id <> 'patrimonio-fotos') with check (bucket_id <> 'patrimonio-fotos');
