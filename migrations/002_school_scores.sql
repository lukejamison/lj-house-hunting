alter table listings add column if not exists school_elementary integer;
alter table listings add column if not exists school_middle integer;
alter table listings add column if not exists school_high integer;

alter table listings add constraint listings_school_elementary_check
  check (school_elementary is null or (school_elementary between 1 and 10));
alter table listings add constraint listings_school_middle_check
  check (school_middle is null or (school_middle between 1 and 10));
alter table listings add constraint listings_school_high_check
  check (school_high is null or (school_high between 1 and 10));
