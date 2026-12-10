-- Commit the enum values before using them in constraints and indexes.
alter type public.booking_status add value 'held';
alter type public.booking_status add value 'expired';
