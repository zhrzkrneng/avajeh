CREATE TYPE "public"."order_channel" AS ENUM('web', 'app', 'bazaar', 'myket');--> statement-breakpoint
CREATE TYPE "public"."store_name" AS ENUM('bazaar', 'myket');--> statement-breakpoint
CREATE TABLE "store_purchases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store" "store_name" NOT NULL,
	"purchase_token" text NOT NULL,
	"sku" text NOT NULL,
	"order_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"store_order_id" text,
	"raw" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "channel" "order_channel" DEFAULT 'web' NOT NULL;--> statement-breakpoint
ALTER TABLE "store_purchases" ADD CONSTRAINT "store_purchases_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_purchases" ADD CONSTRAINT "store_purchases_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "store_purchases_token_uq" ON "store_purchases" USING btree ("store","purchase_token");--> statement-breakpoint
CREATE UNIQUE INDEX "store_purchases_order_uq" ON "store_purchases" USING btree ("order_id");