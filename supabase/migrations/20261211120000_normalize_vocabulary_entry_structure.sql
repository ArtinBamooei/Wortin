-- Wortin: additive, backward-compatible lexical-entry structure.
-- Preserve every legacy vocabulary row and every source field.

alter table public.vocabulary
  add column if not exists entry_kind text not null default 'lexical_item',
  add column if not exists review_status text not null default 'imported_unverified',
  add column if not exists normalized_headword text
    generated always as (lower(btrim(headword))) stored;

alter table public.vocabulary
  add constraint vocabulary_entry_kind_check
    check (entry_kind in ('lexical_item','multiword_expression','abbreviation','word_formation_element','operator','other')),
  add constraint vocabulary_review_status_check
    check (review_status in ('imported_unverified','needs_review','verified'));

update public.vocabulary
set entry_kind = case
  when word_type ilike '%Wortgruppe%' then 'multiword_expression'
  when word_type ilike '%Abkürzung%' then 'abbreviation'
  when word_type ilike '%Wortbildungselement%' then 'word_formation_element'
  when word_type ilike '%Operator%' then 'operator'
  else 'lexical_item'
end
where entry_kind='lexical_item';

create index if not exists idx_vocabulary_normalized_headword
  on public.vocabulary (normalized_headword);
create index if not exists idx_vocabulary_entry_kind
  on public.vocabulary (entry_kind);
create index if not exists idx_vocabulary_review_status
  on public.vocabulary (review_status);

-- Canonical grammatical class catalog. Source word_type is retained verbatim.
create table if not exists public.vocabulary_class_catalog (
  class_code text primary key,
  label_de text not null unique,
  created_at timestamptz not null default now(),
  constraint vocabulary_class_catalog_code_check check (
    class_code in (
      'noun','verb','adjective','adverb','preposition','conjunction',
      'pronoun','numeral','determiner','particle','interjection',
      'verb_particle','word_group','word_formation_element',
      'abbreviation','operator','other'
    )
  )
);

insert into public.vocabulary_class_catalog(class_code,label_de) values
 ('noun','Nomen'),('verb','Verb'),('adjective','Adjektiv'),
 ('adverb','Adverb'),('preposition','Präposition'),
 ('conjunction','Konjunktion'),('pronoun','Pronomen'),
 ('numeral','Numerale'),('determiner','Determinativ'),
 ('particle','Partikel'),('interjection','Interjektion'),
 ('verb_particle','Verbpartikel'),('word_group','Wortgruppe'),
 ('word_formation_element','Wortbildungselement'),
 ('abbreviation','Abkürzung'),('operator','Operator'),('other','Sonstige')
on conflict (class_code) do update set label_de=excluded.label_de;

create table if not exists public.vocabulary_word_classes (
  vocabulary_id bigint not null references public.vocabulary(id) on delete cascade,
  class_code text not null references public.vocabulary_class_catalog(class_code),
  source_class_label text not null,
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (vocabulary_id,class_code)
);

insert into public.vocabulary_word_classes
  (vocabulary_id,class_code,source_class_label,is_primary)
select
  v.id,
  case lower(btrim(t.token))
    when 'nomen' then 'noun'
    when 'verb' then 'verb'
    when 'adjektiv' then 'adjective'
    when 'adverb' then 'adverb'
    when 'präposition' then 'preposition'
    when 'konjunktion' then 'conjunction'
    when 'pronomen' then 'pronoun'
    when 'numerale' then 'numeral'
    when 'determinativ' then 'determiner'
    when 'partikel' then 'particle'
    when 'interjektion' then 'interjection'
    when 'verbpartikel' then 'verb_particle'
    when 'wortgruppe' then 'word_group'
    when 'wortbildungselement' then 'word_formation_element'
    when 'abkürzung' then 'abbreviation'
    when 'operator' then 'operator'
    else 'other'
  end,
  btrim(t.token),
  t.ordinality=1
from public.vocabulary v
cross join lateral unnest(string_to_array(coalesce(v.word_type,''),'/'))
  with ordinality as t(token,ordinality)
where btrim(t.token)<>''
on conflict (vocabulary_id,class_code) do update
set source_class_label=excluded.source_class_label,
    is_primary=excluded.is_primary;

create index if not exists idx_vocabulary_word_classes_class
  on public.vocabulary_word_classes(class_code,vocabulary_id);

-- One-to-many senses. Existing full meanings are copied verbatim as one
-- legacy sense; semicolon fragments are NOT assumed to be separate senses.
create table if not exists public.vocabulary_senses (
  id bigint generated always as identity primary key,
  vocabulary_id bigint not null references public.vocabulary(id) on delete cascade,
  sense_order smallint not null default 1 check (sense_order > 0),
  meaning_fa text not null check (btrim(meaning_fa)<>''),
  examples_de jsonb not null default '[]'::jsonb
    check (jsonb_typeof(examples_de)='array'),
  usage_label text,
  cefr_level text check (cefr_level is null or cefr_level in ('A1','A2','B1','B2','C1','C2')),
  sense_status text not null default 'legacy_unreviewed'
    check (sense_status in ('legacy_unreviewed','needs_review','verified')),
  source_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (vocabulary_id,sense_order)
);

insert into public.vocabulary_senses
  (vocabulary_id,sense_order,meaning_fa,examples_de,sense_status,source_note)
select id,1,meaning_fa,coalesce(examples_de,'[]'::jsonb),
       'legacy_unreviewed','Copied verbatim from legacy vocabulary row; not yet sense-disambiguated.'
from public.vocabulary
on conflict (vocabulary_id,sense_order) do nothing;

create index if not exists idx_vocabulary_senses_vocabulary
  on public.vocabulary_senses(vocabulary_id,sense_order);
create index if not exists idx_vocabulary_senses_cefr
  on public.vocabulary_senses(cefr_level);

-- Type-specific grammar and pronunciation data. Sparse by design:
-- no unverified forms, IPA, or CEFR values are fabricated.
create table if not exists public.vocabulary_grammar (
  vocabulary_id bigint primary key references public.vocabulary(id) on delete cascade,
  noun_plural text,
  noun_genitive text,
  verb_infinitive text,
  verb_preterite text,
  verb_participle_ii text,
  verb_auxiliary text check (verb_auxiliary is null or verb_auxiliary in ('haben','sein','both')),
  verb_is_separable boolean,
  verb_is_reflexive boolean,
  verb_valency jsonb not null default '[]'::jsonb check (jsonb_typeof(verb_valency)='array'),
  adjective_comparative text,
  adjective_superlative text,
  preposition_cases jsonb not null default '[]'::jsonb check (jsonb_typeof(preposition_cases)='array'),
  ipa text,
  cefr_level text check (cefr_level is null or cefr_level in ('A1','A2','B1','B2','C1','C2')),
  verification_status text not null default 'unverified'
    check (verification_status in ('unverified','needs_review','verified')),
  source_name text,
  source_url text,
  verified_at timestamptz,
  updated_at timestamptz not null default now()
);

-- All dictionary structure is publicly readable, never publicly writable.
alter table public.vocabulary_class_catalog enable row level security;
alter table public.vocabulary_word_classes enable row level security;
alter table public.vocabulary_senses enable row level security;
alter table public.vocabulary_grammar enable row level security;

drop policy if exists "Public read vocabulary class catalog" on public.vocabulary_class_catalog;
create policy "Public read vocabulary class catalog"
  on public.vocabulary_class_catalog for select to anon,authenticated using (true);
drop policy if exists "Public read vocabulary word classes" on public.vocabulary_word_classes;
create policy "Public read vocabulary word classes"
  on public.vocabulary_word_classes for select to anon,authenticated using (true);
drop policy if exists "Public read vocabulary senses" on public.vocabulary_senses;
create policy "Public read vocabulary senses"
  on public.vocabulary_senses for select to anon,authenticated using (true);
drop policy if exists "Public read vocabulary grammar" on public.vocabulary_grammar;
create policy "Public read vocabulary grammar"
  on public.vocabulary_grammar for select to anon,authenticated using (true);

revoke all on public.vocabulary_class_catalog from anon,authenticated;
revoke all on public.vocabulary_word_classes from anon,authenticated;
revoke all on public.vocabulary_senses from anon,authenticated;
revoke all on public.vocabulary_grammar from anon,authenticated;
grant select on public.vocabulary_class_catalog to anon,authenticated;
grant select on public.vocabulary_word_classes to anon,authenticated;
grant select on public.vocabulary_senses to anon,authenticated;
grant select on public.vocabulary_grammar to anon,authenticated;

-- Child-table edits must invalidate the vocabulary client cache too.
drop trigger if exists vocabulary_senses_manifest_after_change on public.vocabulary_senses;
create trigger vocabulary_senses_manifest_after_change
  after insert or update or delete or truncate on public.vocabulary_senses
  for each statement execute function public.bump_vocabulary_manifest();

drop trigger if exists vocabulary_grammar_manifest_after_change on public.vocabulary_grammar;
create trigger vocabulary_grammar_manifest_after_change
  after insert or update or delete or truncate on public.vocabulary_grammar
  for each statement execute function public.bump_vocabulary_manifest();

drop trigger if exists vocabulary_word_classes_manifest_after_change on public.vocabulary_word_classes;
create trigger vocabulary_word_classes_manifest_after_change
  after insert or update or delete or truncate on public.vocabulary_word_classes
  for each statement execute function public.bump_vocabulary_manifest();

-- One explicit version bump for this structural release.
update public.vocabulary_manifest
set version=version+1,
    row_count=(select count(*) from public.vocabulary),
    updated_at=clock_timestamp()
where singleton is true;
