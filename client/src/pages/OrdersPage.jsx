import React, { useState } from "react";
import { Link } from "react-router-dom";
import { QrCode, ShoppingBag, RotateCcw } from "lucide-react";
import { useStore } from "../context/StoreContext";
import { Badge, Button, Card, EmptyState, ListSkeleton } from "../components/ui";
import { PickupPassModal } from "../components/store/PickupPassModal";

const STATUS_BADGE = {
  pending_payment: { label: "Pending Counter Payment", variant: "warning" },
  paid: { label: "Paid", variant: "success" },
  ready: { label: "Ready for Pickup", variant: "success" },
  picked_up: { label: "Picked Up", variant: "navy" },
  cancelled: { label: "Cancelled", variant: "danger" },
  refunded: { label: "Refunded", variant: "danger" },
  "Ready for Pickup": { label: "Ready for Pickup", variant: "success" },
  "Pending Pickup": { label: "Pending Pickup", variant: "warning" },
};

export function OrdersPage() {
  const { studentOrders, isLoading, isError, error, refreshStore } = useStore();
  const [selectedOrder, setSelectedOrder] = useState(null);

  return (
    <div className="max-w-4xl mx-auto py-4 text-left space-y-5 animate-reveal-up">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-heading font-extrabold text-2xl text-brand-navy">
            My SAC Store Orders
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Track order status and open your single-use pickup pass at SAC Counter #2.
          </p>
        </div>

        <Link to="/store">
          <Button variant={studentOrders.length > 0 ? "secondary" : "primary"} size="md">
            <ShoppingBag className="w-4 h-4" aria-hidden="true" />
            <span>Visit SAC Store</span>
          </Button>
        </Link>
      </div>

      {isLoading ? (
        <ListSkeleton rows={4} />
      ) : isError ? (
        <EmptyState
          isError
          title="Could not load orders"
          message={error?.message || "Failed to sync your SAC Store orders."}
          actionText="Retry"
          onAction={refreshStore}
        />
      ) : studentOrders.length === 0 ? (
        <EmptyState
          title="No store orders yet"
          message="Order official lab kits, calculators, or notebooks from SAC Store to get an instant pickup pass."
          actionText="Browse SAC Store"
          onAction={() => {
            window.location.href = "/store";
          }}
        />
      ) : (
        <div className="space-y-3">
          {studentOrders.map((order) => {
            const st = STATUS_BADGE[order.status] || {
              label: order.status,
              variant: "neutral",
            };
            const hasPickupPass = Boolean(order.pickupCode && order.status !== "pending_payment");
            return (
              <Card key={order.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-heading font-bold text-sm text-brand-navy">
                      Order #{order.id}
                    </span>
                    <Badge variant={st.variant}>{st.label}</Badge>
                  </div>
                  <p className="text-xs text-slate-600 truncate">
                    {(order.items || []).map((it) => `${it.quantity}× ${it.name}`).join(", ")}
                  </p>
                  <p className="text-xs text-slate-500">
                    Total: <strong className="text-brand-navy">₹{Number(order.totalAmount || 0).toLocaleString("en-IN")}</strong> •{" "}
                    {order.pickupSlot || "SAC Counter #2"}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {hasPickupPass ? (
                    <Button variant="primary" size="sm" onClick={() => setSelectedOrder(order)}>
                      <QrCode className="w-4 h-4" />
                      <span>Open Pickup Pass</span>
                    </Button>
                  ) : (
                    <Button variant="secondary" size="sm" onClick={refreshStore}>
                      <RotateCcw className="w-4 h-4" />
                      <span>Refresh Status</span>
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {selectedOrder && (
        <PickupPassModal
          isOpen={Boolean(selectedOrder)}
          onClose={() => setSelectedOrder(null)}
          order={selectedOrder}
        />
      )}
    </div>
  );
}
