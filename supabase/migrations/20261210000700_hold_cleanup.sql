create extension if not exists pg_cron;
select cron.schedule('atithi-expire-holds','* * * * *','select atithi_private.expire_holds()');
