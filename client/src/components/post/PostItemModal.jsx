import React, { useState, useRef, useEffect, useMemo } from "react";
import {
  Camera,
  Image as ImageIcon,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  Trash2,
  GripVertical,
  Sparkles,
  Tag,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
} from "lucide-react";
import { CATEGORIES, BRANCHES, YEARS } from "../../data/seedListings";
import { useListings } from "../../context/ListingsContext";
import { useAuth } from "../../context/AuthContext";
import { uploadApi } from "../../services/api";
import { Badge, Button, Input, Modal, Select, Textarea } from "../ui";

const DRAFT_STORAGE_KEY = "unimandi_post_draft_v1";

const SAMPLE_CAMPUS_IMAGES = [
  {
    label: "Textbook / Notes",
    url: "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=600&auto=format&fit=crop&q=80",
  },
  {
    label: "Calculator / Tech",
    url: "https://images.unsplash.com/photo-1587145820266-a5951ee6f620?w=600&auto=format&fit=crop&q=80",
  },
  {
    label: "Lab & Electronics",
    url: "https://images.unsplash.com/photo-1553406830-ef2513450d76?w=600&auto=format&fit=crop&q=80",
  },
  {
    label: "Hostel / Desk",
    url: "https://images.unsplash.com/photo-1580481077191-236b32dfec6b?w=600&auto=format&fit=crop&q=80",
  },
];

const POST_CATEGORIES = CATEGORIES.filter((c) => c !== "All");

/**
 * Client-side 4:3 crop & WebP compression using HTML5 Canvas.
 */
async function compressAndCropToWebP(file, maxWidth = 1200, quality = 0.82) {
  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      try {
        const srcW = img.naturalWidth || img.width;
        const srcH = img.naturalHeight || img.height;
        const targetRatio = 4 / 3;
        const srcRatio = srcW / srcH;

        let cropW = srcW;
        let cropH = srcH;
        let offsetX = 0;
        let offsetY = 0;

        if (srcRatio > targetRatio) {
          cropW = Math.round(srcH * targetRatio);
          offsetX = Math.round((srcW - cropW) / 2);
        } else if (srcRatio < targetRatio) {
          cropH = Math.round(srcW / targetRatio);
          offsetY = Math.round((srcH - cropH) / 2);
        }

        const outW = Math.min(maxWidth, cropW);
        const outH = Math.round(outW / targetRatio);

        const canvas = document.createElement("canvas");
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, offsetX, offsetY, cropW, cropH, 0, 0, outW, outH);

        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(objectUrl);
            if (!blob) {
              resolve(file);
              return;
            }
            const baseName = (file.name || "photo").replace(/\.[^.]+$/, "");
            resolve(new File([blob], `${baseName}.webp`, { type: "image/webp" }));
          },
          "image/webp",
          quality
        );
      } catch {
        URL.revokeObjectURL(objectUrl);
        resolve(file);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };

    img.src = objectUrl;
  });
}

const loadDraft = (defaultLocation) => {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") return parsed;
  } catch {
    /* ignore storage error */
  }
  return {
    type: "Sell",
    category: POST_CATEGORIES[0] || "Books & Notes",
    title: "",
    description: "",
    condition: "Good",
    price: "",
    rentDuration: "per week",
    location: defaultLocation,
    selectedImages: [],
  };
};

export const PostItemModal = ({ isOpen, onClose, onPostSuccess }) => {
  const { listings, addListing } = useListings();
  const { currentUser } = useAuth();
  const galleryInputRef = useRef(null);
  const cameraInputRef = useRef(null);

  const defaultLoc = currentUser?.pickupLocation || "SAC / Central Library";
  const initialDraft = useMemo(() => loadDraft(defaultLoc), [defaultLoc]);

  const [step, setStep] = useState(1); // 1: Photos, 2: Details, 3: Price
  const [isSuccess, setIsSuccess] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [dragIndex, setDragIndex] = useState(null);

  const [type, setType] = useState(initialDraft?.type || "Sell");
  const [category, setCategory] = useState(
    initialDraft?.category || POST_CATEGORIES[0] || "Books & Notes"
  );
  const [title, setTitle] = useState(initialDraft?.title || "");
  const [description, setDescription] = useState(initialDraft?.description || "");
  const [condition, setCondition] = useState(initialDraft?.condition || "Good");
  const [price, setPrice] = useState(initialDraft?.price || "");
  const [rentDuration, setRentDuration] = useState(initialDraft?.rentDuration || "per week");
  const [location, setLocation] = useState(initialDraft?.location || defaultLoc);
  const [targetBranch, setTargetBranch] = useState(currentUser?.branch || "All Branches");
  const [targetYear, setTargetYear] = useState("All Years");
  const [selectedImages, setSelectedImages] = useState(initialDraft?.selectedImages || []);

  // Draft Auto-Save
  useEffect(() => {
    if (isSuccess) return;
    try {
      localStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify({
          type,
          category,
          title,
          description,
          condition,
          price,
          rentDuration,
          location,
          selectedImages,
        })
      );
    } catch {
      /* ignore quota error */
    }
  }, [type, category, title, description, condition, price, rentDuration, location, selectedImages, isSuccess]);

  // Price Hint computed from similar listings
  const priceHint = useMemo(() => {
    const similar = listings.filter(
      (l) => l.category === category && l.type === type && Number(l.price) > 0
    );
    const pool =
      similar.length > 0
        ? similar
        : listings.filter((l) => l.type === type && Number(l.price) > 0);
    if (pool.length === 0) return null;

    const sorted = pool.map((l) => Number(l.price)).sort((a, b) => a - b);
    const min = sorted[0];
    const max = sorted[sorted.length - 1];
    const median = sorted[Math.floor(sorted.length / 2)];
    return { min, max, median, count: pool.length };
  }, [listings, category, type]);

  if (!isOpen) return null;

  const handleUploadFiles = async (fileList) => {
    setErrorMsg("");
    const files = Array.from(fileList || []).filter((f) => f.type.startsWith("image/"));
    if (files.length === 0) {
      setErrorMsg("Please select valid image files (JPG, PNG, WebP).");
      return;
    }

    const remaining = Math.max(0, 5 - selectedImages.length);
    if (remaining === 0) {
      setErrorMsg("Maximum 5 photos allowed per listing.");
      return;
    }

    setIsUploading(true);
    try {
      const croppedFiles = await Promise.all(
        files.slice(0, remaining).map((f) => compressAndCropToWebP(f))
      );
      const res = await uploadApi.uploadMultiple(croppedFiles);
      if (res?.urls?.length) {
        setSelectedImages((prev) => [...prev, ...res.urls].slice(0, 5));
      }
    } catch (err) {
      setErrorMsg(err.message || "Could not upload image(s).");
    } finally {
      setIsUploading(false);
    }
  };

  const reorderImage = (fromIdx, toIdx) => {
    if (fromIdx === toIdx || toIdx < 0 || toIdx >= selectedImages.length) return;
    setSelectedImages((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  };

  const handleDiscardDraft = () => {
    localStorage.removeItem(DRAFT_STORAGE_KEY);
    setType("Sell");
    setCategory(POST_CATEGORIES[0] || "Books & Notes");
    setTitle("");
    setDescription("");
    setCondition("Good");
    setPrice("");
    setRentDuration("per week");
    setLocation(defaultLoc);
    setSelectedImages([]);
    setStep(1);
    setErrorMsg("");
  };

  const handleNext = () => {
    setErrorMsg("");
    if (step === 1 && selectedImages.length === 0) {
      setErrorMsg("Add or pick at least 1 photo so peers can inspect your item.");
      return;
    }
    if (step === 2 && !title.trim()) {
      setErrorMsg("Please enter a clear item title.");
      return;
    }
    setStep((s) => Math.min(3, s + 1));
  };

  const handlePublish = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    if (!price || Number(price) <= 0) {
      setErrorMsg("Please enter a valid price greater than ₹0.");
      return;
    }

    setIsSubmitting(true);
    try {
      const created = await addListing({
        type,
        category,
        subcategory: "General",
        title: title.trim(),
        description: description.trim(),
        condition,
        price: Number(price),
        rentDuration: type === "Rent" ? rentDuration : null,
        location: location.trim() || "Campus Hub",
        images:
          selectedImages.length > 0 ? selectedImages : [SAMPLE_CAMPUS_IMAGES[0].url],
        targetBranch,
        targetYear,
      });

      localStorage.removeItem(DRAFT_STORAGE_KEY);
      setIsSuccess(true);
      setTimeout(() => {
        setIsSuccess(false);
        setStep(1);
        onClose();
        if (onPostSuccess) onPostSuccess(created);
      }, 900);
    } catch (err) {
      setErrorMsg(err.message || "Failed to publish listing. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const stepLabels = ["1. Photos", "2. Details", "3. Price"];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isSuccess ? "Listing Published!" : "Post an Item on UniMandi"}
      maxWidth="max-w-xl"
    >
      {isSuccess ? (
        <div className="py-10 text-center space-y-3">
          <div className="w-16 h-16 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-9 h-9" />
          </div>
          <h3 className="font-heading font-extrabold text-xl text-[#1B2A47]">
            Live on Campus Feed!
          </h3>
          <p className="text-sm text-slate-600">
            Peers can now discover your listing and send offers in real time.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Stepper Header */}
          <div className="flex items-center justify-between gap-2">
            <div className="grid grid-cols-3 gap-2 flex-1">
              {stepLabels.map((lbl, idx) => {
                const sNum = idx + 1;
                const active = step === sNum;
                const done = step > sNum;
                return (
                  <button
                    key={lbl}
                    type="button"
                    onClick={() => {
                      if (done) setStep(sNum);
                    }}
                    className={`min-h-[38px] px-2 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                      active
                        ? "bg-[#1B2A47] text-white border-[#1B2A47]"
                        : done
                        ? "bg-emerald-50 text-emerald-700 border-emerald-300"
                        : "bg-slate-100 text-slate-500 border-slate-200"
                    }`}
                  >
                    {lbl}
                  </button>
                );
              })}
            </div>

            {(title || selectedImages.length > 0 || price) && (
              <button
                type="button"
                onClick={handleDiscardDraft}
                title="Clear saved draft"
                className="min-h-[38px] px-2.5 rounded-xl text-[11px] font-semibold text-slate-500 hover:text-rose-600 hover:bg-rose-50 inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Clear Draft</span>
              </button>
            )}
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium"
            >
              {errorMsg}
            </div>
          )}

          {/* STEP 1: PHOTOS (Camera + Gallery + WebP Crop + Drag-to-Reorder) */}
          {step === 1 && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    void handleUploadFiles(e.target.files);
                    e.target.value = "";
                  }}
                />
                <input
                  ref={galleryInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    void handleUploadFiles(e.target.files);
                    e.target.value = "";
                  }}
                />

                <Button
                  variant="secondary"
                  isLoading={isUploading}
                  onClick={() => cameraInputRef.current?.click()}
                  className="w-full border-dashed border-2"
                >
                  <Camera className="w-4 h-4 text-[#FF8A2A]" />
                  <span>Take Photo</span>
                </Button>

                <Button
                  variant="secondary"
                  isLoading={isUploading}
                  onClick={() => galleryInputRef.current?.click()}
                  className="w-full border-dashed border-2"
                >
                  <ImageIcon className="w-4 h-4 text-[#1B2A47]" />
                  <span>Choose Gallery</span>
                </Button>
              </div>

              <p className="text-[11px] text-slate-500">
                Photos are automatically cropped (4:3) &amp; compressed to WebP before upload. Drag thumbnails to set your cover photo.
              </p>

              {selectedImages.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {selectedImages.map((url, idx) => (
                    <div
                      key={`${url}-${idx}`}
                      draggable
                      onDragStart={() => setDragIndex(idx)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => {
                        if (dragIndex !== null) reorderImage(dragIndex, idx);
                        setDragIndex(null);
                      }}
                      className="relative group rounded-xl overflow-hidden border border-slate-200 bg-slate-100 aspect-[4/3] cursor-move"
                    >
                      <img src={url} alt={`Upload ${idx + 1}`} className="w-full h-full object-cover" />
                      {idx === 0 && (
                        <span className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-md bg-[#1B2A47] text-white text-[10px] font-bold">
                          Cover
                        </span>
                      )}
                      <GripVertical
                        className="w-4 h-4 text-white drop-shadow absolute bottom-1.5 left-1.5"
                        aria-hidden="true"
                      />
                      <div className="absolute top-1.5 right-1.5 flex items-center gap-1">
                        {idx > 0 && (
                          <button
                            type="button"
                            aria-label="Move photo left"
                            onClick={() => reorderImage(idx, idx - 1)}
                            className="w-7 h-7 rounded-lg bg-[#1B2A47]/80 text-white flex items-center justify-center"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {idx < selectedImages.length - 1 && (
                          <button
                            type="button"
                            aria-label="Move photo right"
                            onClick={() => reorderImage(idx, idx + 1)}
                            className="w-7 h-7 rounded-lg bg-[#1B2A47]/80 text-white flex items-center justify-center"
                          >
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label="Remove photo"
                          onClick={() =>
                            setSelectedImages((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="w-7 h-7 rounded-lg bg-rose-600 text-white flex items-center justify-center"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Quick sample campus covers */}
              <div className="space-y-2 pt-1">
                <span className="text-xs font-semibold text-slate-600 block">
                  Or pick a quick sample photo:
                </span>
                <div className="grid grid-cols-4 gap-2">
                  {SAMPLE_CAMPUS_IMAGES.map((sample) => (
                    <button
                      key={sample.label}
                      type="button"
                      onClick={() =>
                        setSelectedImages((prev) =>
                          prev.includes(sample.url) ? prev : [...prev, sample.url].slice(0, 5)
                        )
                      }
                      className="rounded-xl overflow-hidden border border-slate-200 hover:border-[#FF8A2A] transition-colors text-left"
                    >
                      <img
                        src={sample.url}
                        alt={sample.label}
                        className="w-full h-14 object-cover"
                      />
                    </button>
                  ))}
                </div>
              </div>

              <Button onClick={handleNext} variant="primary" size="lg" className="w-full">
                <span>Next: Item Details</span>
                <ArrowRight className="w-4 h-4" />
              </Button>
            </div>
          )}

          {/* STEP 2: DETAILS */}
          {step === 2 && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2.5">
                {["Sell", "Rent"].map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setType(t)}
                    className={`min-h-[44px] rounded-xl font-bold text-sm border transition-all ${
                      type === t
                        ? "bg-[#1B2A47] text-white border-[#1B2A47]"
                        : "bg-white text-[#1B2A47] border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    {t === "Sell" ? "For Sale" : "For Rent"}
                  </button>
                ))}
              </div>

              <Input
                label="Item Title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Casio fx-991CW Calculator / CLRS Textbook"
                required
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <Select
                  label="Category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  options={POST_CATEGORIES}
                />
                <Select
                  label="Condition"
                  value={condition}
                  onChange={(e) => setCondition(e.target.value)}
                  options={["New", "Like New", "Good", "Fair"]}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <Input
                  label="Campus Meetup Spot"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="e.g. Central Library / Hostel 4"
                />
                <Select
                  label="Best Fit Branch"
                  value={targetBranch}
                  onChange={(e) => setTargetBranch(e.target.value)}
                  options={["All Branches", ...BRANCHES]}
                />
              </div>

              <Select
                label="Recommended Year"
                value={targetYear}
                onChange={(e) => setTargetYear(e.target.value)}
                options={["All Years", ...YEARS]}
              />

              <Textarea
                label="Description (Optional)"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Mention edition, battery status, accessories included, or flexible handover times..."
              />

              <div className="flex gap-3">
                <Button variant="secondary" onClick={() => setStep(1)} className="shrink-0">
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back</span>
                </Button>
                <Button variant="primary" onClick={handleNext} className="flex-1">
                  <span>Next: Set Price</span>
                  <ArrowRight className="w-4 h-4" />
                </Button>
              </div>
            </div>
          )}

          {/* STEP 3: PRICE & PUBLISH */}
          {step === 3 && (
            <form onSubmit={handlePublish} className="space-y-4">
              {priceHint && (
                <div className="p-3.5 rounded-xl bg-orange-50/80 border border-[#FF8A2A]/30 flex items-start gap-2.5 text-xs">
                  <Sparkles className="w-4 h-4 text-[#FF8A2A] shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-bold text-[#1B2A47]">
                      Similar {category} {type === "Rent" ? "rentals" : "listings"} on campus:
                    </p>
                    <p className="text-slate-600">
                      Typical range <strong>₹{priceHint.min}</strong> –{" "}
                      <strong>₹{priceHint.max}</strong> (median{" "}
                      <button
                        type="button"
                        onClick={() => setPrice(String(priceHint.median))}
                        className="underline font-bold text-[#C25A0A]"
                      >
                        ₹{priceHint.median}
                      </button>
                      ).
                    </p>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <Input
                  label={type === "Rent" ? "Rent Price (₹)" : "Selling Price (₹)"}
                  type="number"
                  min="1"
                  max="500000"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  placeholder="e.g. 450"
                  leftIcon={<Tag className="w-4 h-4" />}
                  required
                />
                {type === "Rent" && (
                  <Select
                    label="Rent Billing Period"
                    value={rentDuration}
                    onChange={(e) => setRentDuration(e.target.value)}
                    options={["per day", "per week", "per month", "per semester"]}
                  />
                )}
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-3 text-xs">
                <img
                  src={selectedImages[0] || SAMPLE_CAMPUS_IMAGES[0].url}
                  alt={title}
                  className="w-16 h-12 rounded-lg object-cover border border-slate-200 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <Badge variant={type === "Rent" ? "orange" : "navy"}>{type}</Badge>
                    <span className="text-[11px] font-semibold text-slate-500">{condition}</span>
                  </div>
                  <p className="font-bold text-[#1B2A47] truncate mt-0.5">{title}</p>
                  <p className="text-slate-500 truncate">{location}</p>
                </div>
              </div>

              <div className="flex gap-3 pt-1">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setStep(2)}
                  className="shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back</span>
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  isLoading={isSubmitting}
                  className="flex-1"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Publish Listing</span>
                </Button>
              </div>
            </form>
          )}
        </div>
      )}
    </Modal>
  );
};
