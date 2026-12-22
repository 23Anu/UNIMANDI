import React, { useState } from "react";
import { PlusCircle, Edit3, Trash2, Eye, ExternalLink, RefreshCw, CheckCircle2 } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useListings } from "../../context/ListingsContext";
import { Button, EmptyState, Input, Modal, Select, StatusBadge, Tabs, Textarea, TypeBadge } from "../ui";

export const MyListingsTabs = ({ onOpenPostModal, onSelectListing }) => {
  const { currentUser } = useAuth();
  const {
    listings,
    savedListings,
    updateListing,
    updateListingStatus,
    renewListing,
    deleteListing,
    toggleWishlist,
  } = useListings();

  const [activeTab, setActiveTab] = useState("Active"); // Active | Sold | Saved
  const [editingItem, setEditingItem] = useState(null);
  const [editTitle, setEditTitle] = useState("");
  const [editPrice, setEditPrice] = useState("");
  const [editCondition, setEditCondition] = useState("Good");
  const [editDescription, setEditDescription] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const myListings = listings.filter((l) => l.userId === currentUser?.id);
  const activeItems = myListings.filter(
    (item) => item.status === "Available" || item.status === "Reserved"
  );
  const soldItems = myListings.filter(
    (item) =>
      item.status === "Sold" ||
      item.status === "Rented Out" ||
      item.status === "Sold / Rented Out"
  );

  const displayedItems =
    activeTab === "Active" ? activeItems : activeTab === "Sold" ? soldItems : savedListings;

  const openEditModal = (item) => {
    setEditingItem(item);
    setEditTitle(item.title || "");
    setEditPrice(String(item.price || ""));
    setEditCondition(item.condition || "Good");
    setEditDescription(item.description || "");
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingItem) return;
    setSavingEdit(true);
    try {
      await updateListing(editingItem.id, {
        title: editTitle.trim(),
        price: Number(editPrice),
        condition: editCondition,
        description: editDescription.trim(),
      });
      setEditingItem(null);
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="space-y-5 text-left">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-2xl bg-white border border-slate-200 shadow-card">
        <div>
          <h2 className="font-heading font-bold text-xl text-brand-navy">
            My Items &amp; Saved Deals
          </h2>
          <p className="text-xs text-slate-600">
            Edit posts, mark sold/available, renew stale listings, or revisit saved items.
          </p>
        </div>

        <Button onClick={onOpenPostModal} variant="primary" size="sm" className="shrink-0">
          <PlusCircle className="w-4 h-4" />
          <span>Post New Item</span>
        </Button>
      </div>

      <Tabs
        activeTab={activeTab}
        onChange={setActiveTab}
        tabs={[
          { id: "Active", label: "Active", badge: activeItems.length },
          { id: "Sold", label: "Sold / Rented", badge: soldItems.length },
          { id: "Saved", label: "Saved", badge: savedListings.length },
        ]}
      />

      {displayedItems.length === 0 ? (
        <EmptyState
          title={`No ${activeTab} listings`}
          message={
            activeTab === "Saved"
              ? "Save items with the heart icon on any listing card to find them here."
              : `You don't have any items currently under "${activeTab}".`
          }
          actionText="Post an Item"
          onAction={onOpenPostModal}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {displayedItems.map((item) => {
            const isOwn = item.userId === currentUser?.id;
            const soldStatus = item.type === "Rent" ? "Rented Out" : "Sold";
            return (
              <div
                key={item.id}
                className="bg-white rounded-2xl border border-slate-200 p-4 shadow-card flex flex-col justify-between gap-3"
              >
                <div className="space-y-3">
                  <div className="relative aspect-[16/10] rounded-xl overflow-hidden bg-slate-100">
                    <img
                      src={
                        item.images?.[0] ||
                        "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=600&auto=format&fit=crop&q=80"
                      }
                      alt={item.title}
                      loading="lazy"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute top-2 left-2">
                      <TypeBadge type={item.type} />
                    </div>
                    <div className="absolute top-2 right-2">
                      <StatusBadge status={item.status} />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                      <span className="font-semibold truncate">
                        {item.category}
                      </span>
                      <span className="flex items-center gap-1 shrink-0">
                        <Eye className="w-3.5 h-3.5" aria-hidden="true" /> {item.views || 1} views
                      </span>
                    </div>

                    <h3 className="font-heading font-bold text-sm text-brand-navy line-clamp-1">
                      {item.title}
                    </h3>

                    <div className="flex items-baseline gap-1 mt-1">
                      <span className="font-heading font-extrabold text-lg text-brand-navy">
                        ₹{Number(item.price || 0).toLocaleString("en-IN")}
                      </span>
                      {item.type === "Rent" && item.rentDuration && (
                        <span className="text-xs text-slate-500">
                          /{item.rentDuration.replace("per ", "")}
                        </span>
                      )}
                    </div>

                    {isOwn && (item.isExpired || (item.expiresInDays != null && item.expiresInDays <= 5)) && (
                      <div
                        className={`mt-2 px-2.5 py-1.5 rounded-control text-xs font-semibold flex items-center justify-between gap-2 ${
                          item.isExpired
                            ? "bg-danger-light text-danger-dark border border-danger-border"
                            : "bg-warning-light text-warning-dark border border-warning-border"
                        }`}
                      >
                        <span>
                          {item.isExpired
                            ? "Expired (hidden from feed)"
                            : `Expires in ${item.expiresInDays} day${item.expiresInDays === 1 ? "" : "s"}`}
                        </span>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => renewListing(item.id)}
                          className="underline font-bold shrink-0 px-2"
                        >
                          Renew 30d
                        </Button>
                      </div>
                    )}
                    {isOwn && !item.isExpired && (item.expiresInDays == null || item.expiresInDays > 5) && (
                      <p className="text-xs text-slate-500 mt-1">
                        Auto-expires in {item.expiresInDays ?? 30} days
                      </p>
                    )}
                  </div>
                </div>

                {/* Actions */}
                <div className="pt-3 border-t border-slate-100 space-y-2">
                  {isOwn && activeTab !== "Saved" ? (
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => openEditModal(item)}
                        className="bg-slate-100 hover:bg-slate-200 border-0 shadow-none"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </Button>

                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          updateListingStatus(
                            item.id,
                            item.status === "Available" ? soldStatus : "Available"
                          )
                        }
                        className="bg-success-light hover:bg-emerald-100 text-success-dark border-success-border"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>
                          {item.status === "Available" ? `Mark ${soldStatus}` : "Mark Available"}
                        </span>
                      </Button>

                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => renewListing(item.id)}
                        className="bg-orange-50 hover:bg-orange-100 text-orange-700 border-orange-200"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Renew</span>
                      </Button>
                    </div>
                  ) : null}

                  <div className="flex items-center justify-between pt-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onSelectListing(item)}
                      className="px-2 hover:text-brand-orange"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open Listing</span>
                    </Button>

                    {activeTab === "Saved" ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => toggleWishlist(item.id)}
                        className="text-danger-dark hover:bg-danger-light"
                      >
                        Remove Saved
                      </Button>
                    ) : isOwn ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => {
                          if (window.confirm(`Permanently delete "${item.title}"?`)) {
                            deleteListing(item.id);
                          }
                        }}
                        aria-label="Delete listing"
                        className="text-danger-dark hover:bg-danger-light"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Edit Listing Modal */}
      <Modal
        isOpen={Boolean(editingItem)}
        onClose={() => setEditingItem(null)}
        title="Edit Listing"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <Input
            label="Title"
            value={editTitle}
            onChange={(e) => setEditTitle(e.target.value)}
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Price (₹)"
              type="number"
              min="1"
              value={editPrice}
              onChange={(e) => setEditPrice(e.target.value)}
              required
            />
            <Select
              label="Condition"
              value={editCondition}
              onChange={(e) => setEditCondition(e.target.value)}
              options={["New", "Like New", "Good", "Fair"]}
            />
          </div>
          <Textarea
            label="Description"
            value={editDescription}
            onChange={(e) => setEditDescription(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setEditingItem(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={savingEdit}>
              Save Changes
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
