
create table public.profiles(id uuid primary key references auth.users on delete cascade, role text not null default 'customer' check(role in ('customer','admin')));
create function public.new_profile() returns trigger language plpgsql security definer set search_path=public as $$ begin insert into profiles(id) values(new.id); return new; end; $$;
create trigger pcforge_profile after insert on auth.users for each row execute function public.new_profile();
create table public.products(id bigint generated always as identity primary key,name text not null,category text not null,price numeric(12,2) not null check(price>=0),stock integer not null check(stock>=0),description text not null default '',image_url text not null default '',specs jsonb not null default '{}',active boolean not null default true,created_at timestamptz default now());
create table public.cart_items(user_id uuid references auth.users on delete cascade,product_id bigint references products,quantity integer not null check(quantity between 1 and 100),primary key(user_id,product_id));
create table public.coupons(code text primary key,discount_percent numeric check(discount_percent between 0 and 100),expires_at timestamptz,active boolean default true);
create table public.orders(id uuid primary key default gen_random_uuid(),user_id uuid references auth.users,status text not null default 'pending_payment',total numeric(12,2) not null,shipping_address text not null,idempotency_key uuid not null,created_at timestamptz default now(),unique(user_id,idempotency_key));
create table public.order_items(order_id uuid references orders on delete cascade,product_id bigint references products,quantity int check(quantity>0),unit_price numeric(12,2),primary key(order_id,product_id));
alter table profiles enable row level security; alter table products enable row level security; alter table cart_items enable row level security; alter table coupons enable row level security; alter table orders enable row level security; alter table order_items enable row level security;
-- No client policies: all data access goes through the authorized Express API.
insert into products(name,category,price,stock,description,specs) values
('AMD Ryzen 5 5600','CPU',5995,12,'6-core desktop processor','{"socket":"AM4"}'),
('B550M motherboard','Motherboard',4895,10,'AM4 motherboard','{"socket":"AM4","ram":"DDR4"}'),
('16GB DDR4 kit','RAM',1895,20,'Dual-channel memory','{"ram":"DDR4"}'),
('GeForce RTX 4060','GPU',18495,6,'8GB graphics card','{}'),
('500GB NVMe SSD','Storage',1795,15,'Solid state storage','{}'),
('650W power supply','PSU',2995,10,'Desktop power supply','{}'),
('Micro ATX case','Case',1995,8,'Desktop enclosure','{}');
insert into coupons values('FORGE10',10,now()+interval '365 days',true);

