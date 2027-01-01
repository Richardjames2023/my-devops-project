"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Heart, Minus, Plus, ShoppingCart, Truck, RotateCcw, PackageCheck, ImageIcon, CheckCircle2 } from "lucide-react";
import { toast } from "react-toastify";
import type { ProductType } from "@/types";
import { mapCatalogProduct, type CatalogApiProduct } from "@/lib/catalogue-api";
import useCartStore from "@/stores/cartStore";
import { apiRequest, hasAuthSession, restoreAuthSession } from "@/lib/api/client";
import ProductCard from "@/components/ProductCard";


type Props = { product: ProductType; selectedColor: string; selectedSize: string };

const ProductDetailsClient = ({ product, selectedColor: initialColor, selectedSize }: Props) => {
  const [selectedColor, setSelectedColor] = useState(initialColor);
  const [activeImage, setActiveImage] = useState(0);
  const [imageZoom, setImageZoom] = useState(1);
  const [recommendations, setRecommendations] = useState<ProductType[]>([]);
  const [quantity, setQuantity] = useState(1);
  const [saved, setSaved] = useState(false);
  const [savingWishlist, setSavingWishlist] = useState(false);
  const [reviewsData, setReviewsData] = useState<Array<{id:string;rating:number;title:string|null;comment:string;customerName:string;createdAt:string;verifiedPurchase:boolean}>>([]);
  const [reviewSummary, setReviewSummary] = useState({averageRating:0,totalReviews:0});
  const [reviewEligibility, setReviewEligibility] = useState<{canReview:boolean;hasVerifiedPurchase:boolean;existingReview:null|{id:string;rating:number;title:string|null;comment:string;status:string}}>({canReview:false,hasVerifiedPurchase:false,existingReview:null});
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState("");
  const [reviewComment, setReviewComment] = useState("");
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewMessage, setReviewMessage] = useState("");
  const [reviewAuthState, setReviewAuthState] = useState<"checking" | "guest" | "customer">("checking");
  const [reviewEligibilityState, setReviewEligibilityState] = useState<"checking" | "eligible" | "ineligible" | "error">("checking");
  const [activeTab, setActiveTab] = useState<"overview" | "details" | "reviews">("overview");
  const { addToCart } = useCartStore();

  useEffect(() => {
    const title = product.seoTitle?.trim() || `${product.name} | ClickClickBuy`;
    const description = product.seoDescription?.trim() || product.shortDescription?.trim() || product.description?.trim();
    document.title = title;
    const setMeta = (selector: string, attribute: "name" | "property", key: string, value: string) => {
      let element = document.head.querySelector<HTMLMetaElement>(selector);
      if (!element) {
        element = document.createElement("meta");
        element.setAttribute(attribute, key);
        document.head.appendChild(element);
      }
      element.content = value;
    };
    if (description) {
      setMeta('meta[name="description"]', "name", "description", description);
      setMeta('meta[property="og:description"]', "property", "og:description", description);
    }
    setMeta('meta[property="og:title"]', "property", "og:title", title);
    setMeta('meta[property="og:type"]', "property", "og:type", "product");
    return () => { document.title = "ClickClickBuy"; };
  }, [product.name, product.seoTitle, product.seoDescription, product.shortDescription, product.description]);

  const loadReviewEligibility = useCallback(async () => {
    setReviewEligibilityState("checking");
    try {
      const eligibility = await apiRequest<{canReview:boolean;hasVerifiedPurchase:boolean;existingReview:null|{id:string;rating:number;title:string|null;comment:string;status:string}}>(`/reviews/products/${product.id}/eligibility`, {authenticated:true});
      setReviewEligibility(eligibility);
      setReviewEligibilityState(eligibility.canReview || eligibility.existingReview ? "eligible" : "ineligible");
      if (eligibility.existingReview) {
        setReviewRating(eligibility.existingReview.rating);
        setReviewTitle(eligibility.existingReview.title ?? "");
        setReviewComment(eligibility.existingReview.comment);
      }
    } catch {
      setReviewEligibilityState("error");
    }
  }, [product.id]);

  useEffect(() => {
    const openReviewsFromHash = () => {
      if (window.location.hash === "#product-reviews") setActiveTab("reviews");
    };
    openReviewsFromHash();
    window.addEventListener("hashchange", openReviewsFromHash);
    return () => window.removeEventListener("hashchange", openReviewsFromHash);
  }, []);

  useEffect(() => {
    let active = true;
    void apiRequest<{reviews:Array<{id:string;rating:number;title:string|null;comment:string;customerName:string;createdAt:string;verifiedPurchase:boolean}>;summary:{averageRating:number;totalReviews:number}}>(`/reviews/products/${product.id}?page=1&limit=50`)
      .then((result) => { if (active) { setReviewsData(result.reviews ?? []); setReviewSummary(result.summary ?? {averageRating:0,totalReviews:0}); } })
      .catch(() => { if (active) setReviewMessage("Reviews are temporarily unavailable."); });
    void (async () => {
      try {
        if (!(await restoreAuthSession())) {
          if (active) { setReviewAuthState("guest"); setReviewEligibilityState("ineligible"); }
          return;
        }
        if (active) setReviewAuthState("customer");
        // Wishlist availability must never control review eligibility.
        // Load each resource independently so a wishlist failure cannot hide
        // the review form for a customer with a verified delivered purchase.
        void apiRequest<{wishlist:{items:Array<{product:{id:string}}>}}>("/wishlist", {authenticated:true})
          .then((wishlist) => { if (active) setSaved(wishlist.wishlist.items.some((item) => item.product.id === product.id)); })
          .catch(() => undefined);
        await loadReviewEligibility();

      } catch { if (active && !hasAuthSession()) { setReviewAuthState("guest"); setReviewEligibilityState("ineligible"); } }
    })();
    return () => { active = false; };
  }, [loadReviewEligibility, product.id]);

  useEffect(() => {
    let active = true;
    const loadRecommendations = async () => {
      try {
        const categoryResult = await apiRequest<{ items: CatalogApiProduct[] }>(
          `/products?category=${encodeURIComponent(product.categorySlug)}&limit=48&sort=newest`,
        );
        const sameCategory = (categoryResult.items ?? [])
          .filter((item) => String(item.id) !== String(product.id) && item.inStock)
          .map(mapCatalogProduct)
          .slice(0, 5);

        let related = sameCategory;
        if (related.length < 5) {
          const alternativesResult = await apiRequest<{ items: CatalogApiProduct[] }>(
            "/products?limit=48&sort=newest",
          );
          const existingIds = new Set([
            String(product.id),
            ...related.map((item) => String(item.id)),
          ]);
          const alternatives = (alternativesResult.items ?? [])
            .filter((item) => !existingIds.has(String(item.id)) && item.inStock)
            .map(mapCatalogProduct)
            .slice(0, 5 - related.length);
          related = [...related, ...alternatives];
        }

        if (active) setRecommendations(related);
      } catch {
        if (active) setRecommendations([]);
      }
    };

    void loadRecommendations();
    return () => { active = false; };
  }, [product.categorySlug, product.id]);

  const toggleWishlist = async () => {
    if (savingWishlist) return;
    setSavingWishlist(true);
    try {
      if (!(await restoreAuthSession())) { window.location.assign("/login?redirect=" + encodeURIComponent(window.location.pathname + "#product-reviews")); return; }
      const result = saved
        ? await apiRequest<{wishlist:{items:Array<{product:{id:string}}>}}>(`/wishlist/${product.id}`, {method:"DELETE",authenticated:true})
        : await apiRequest<{wishlist:{items:Array<{product:{id:string}}>}}>("/wishlist", {method:"POST",authenticated:true,body:{productId:product.id}});
      setSaved(result.wishlist.items.some((item) => item.product.id === product.id));
      toast.success(saved ? "Removed from saved items" : "Added to saved items");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not update your saved items"); }
    finally { setSavingWishlist(false); }
  };

  const submitReview = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (reviewSubmitting) return;
    setReviewSubmitting(true);
    setReviewMessage("");
    try {
      if (!(await restoreAuthSession())) { window.location.assign("/login?redirect=" + encodeURIComponent(window.location.pathname)); return; }
      const body = {rating:reviewRating,title:reviewTitle.trim() || null,comment:reviewComment.trim()};
      if (reviewEligibility.existingReview) {
        await apiRequest(`/reviews/products/${product.id}/mine`, {method:"PATCH",authenticated:true,body});
      } else {
        await apiRequest(`/reviews/products/${product.id}`, {method:"POST",authenticated:true,body});
      }
      setReviewMessage("Your review has been submitted and is awaiting moderation. It will appear publicly after approval.");
      const eligibility = await apiRequest<typeof reviewEligibility>(`/reviews/products/${product.id}/eligibility`, {authenticated:true});
      setReviewEligibility(eligibility);
      setReviewEligibilityState(eligibility.canReview || eligibility.existingReview ? "eligible" : "ineligible");
      if (eligibility.existingReview) {
        setReviewRating(eligibility.existingReview.rating);
        setReviewTitle(eligibility.existingReview.title ?? "");
        setReviewComment(eligibility.existingReview.comment);
      }
    } catch (error) { setReviewMessage(error instanceof Error ? error.message : "Unable to submit your review."); }
    finally { setReviewSubmitting(false); }
  };

  const gallery = useMemo(() => {
    const unique = [...new Set(Object.values(product.images).filter(Boolean))];
    const chosen = product.images[selectedColor] ?? product.images.default ?? unique[0];
    const available = chosen ? [chosen, ...unique.filter((image) => image !== chosen)] : [];
    return [
      ...available.slice(0, 4),
      ...Array.from({ length: Math.max(0, 4 - available.length) }, () => null),
    ];
  }, [product.images, selectedColor]);

  const discount = product.compareAtPrice && product.compareAtPrice > product.price
    ? Math.round(((product.compareAtPrice - product.price) / product.compareAtPrice) * 100)
    : product.discountPercent ?? null;
  const rating = reviewSummary.totalReviews ? reviewSummary.averageRating : product.reviewSummary?.averageRating;
  const reviews = reviewSummary.totalReviews;
  const stockLabel = product.stockStatus === "out-of-stock"
    ? "Out of stock"
    : product.stockStatus === "low-stock"
      ? "Low stock"
      : "In stock";

  const addProduct = async () => {
    if (product.stockStatus === "out-of-stock") {
      toast.error("This item is currently out of stock");
      return;
    }
    if (product.availableQuantity != null && quantity > product.availableQuantity) {
      toast.error(`Only ${product.availableQuantity} available`);
      return;
    }
    if (!product.productVariantId) { toast.error("This product is not available for purchase yet"); return; }
    try {
      await addToCart({ ...product, productVariantId: product.productVariantId, quantity, selectedColor, selectedSize });
      toast.success("Product added to cart");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not add this product to your cart");
    }
  };

  return (
    <section className="product-detail" aria-label={product.name}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "Product",
            name: product.name,
            description: product.shortDescription?.trim() || product.description,
            image: Object.values(product.images).filter(Boolean),
            sku: product.sku || undefined,
            category: product.categoryName,
            brand: product.brand?.trim() ? { "@type": "Brand", name: product.brand.trim() } : undefined,
            offers: {
              "@type": "Offer",
              priceCurrency: "NGN",
              price: product.price.toFixed(2),
              availability: product.stockStatus === "out-of-stock"
                ? "https://schema.org/OutOfStock"
                : "https://schema.org/InStock",
              url: typeof window !== "undefined" ? window.location.href : undefined,
            },
            ...(reviewSummary.totalReviews > 0 ? {
              aggregateRating: {
                "@type": "AggregateRating",
                ratingValue: reviewSummary.averageRating.toFixed(2),
                reviewCount: reviewSummary.totalReviews,
              },
            } : {}),
          }).replace(/</g, "\\u003c"),
        }}
      />
      <nav className="product-detail__breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Home</Link><span>›</span>
        <Link href={`/products?category=${product.categorySlug}`}>{product.categoryName}</Link><span>›</span>
        <span aria-current="page">{product.name}</span>
      </nav>

      <div className="product-detail__main">
        <div className="product-detail__gallery">
          <div className="product-detail__thumbs" aria-label="Product images">
            {gallery.map((src, index) => (
              <button key={src ?? `photo-placeholder-${index}`} type="button" className={activeImage === index ? "is-active" : ""} onClick={() => { setActiveImage(index); setImageZoom(1); }} aria-label={src ? `View product image ${index + 1}` : `More product photos coming soon, image slot ${index + 1}`} aria-pressed={activeImage === index}>
                {src ? <Image src={src} alt="" fill sizes="76px" /> : <span className="product-detail__thumb-placeholder"><ImageIcon size={19}/><small>Photo</small></span>}
              </button>
            ))}
          </div>
          <div className="product-detail__hero-image">
            {gallery[activeImage] ? (
              <div className="product-detail__hero-image-stage">
                <Image
                  key={gallery[activeImage]}
                  src={gallery[activeImage]}
                  alt={product.name}
                  fill
                  priority
                  sizes="(max-width: 800px) 100vw, 48vw"
                  className="object-contain product-detail__hero-image-photo"
                  style={{ transform: `scale(${imageZoom})` }}
                />
              </div>
            ) : <div className="product-detail__no-image"><ImageIcon size={38}/><strong>More product photos coming soon</strong><span>We’ll add additional product views when they are available.</span></div>}
            {gallery[activeImage] && (
              <div className="product-detail__zoom-controls" aria-label="Image zoom controls">
                <button type="button" onClick={() => setImageZoom((zoom) => Math.max(1, Number((zoom - 0.25).toFixed(2))))} disabled={imageZoom <= 1} aria-label="Zoom out"><Minus size={16}/></button>
                <button type="button" onClick={() => setImageZoom(1)} disabled={imageZoom === 1} aria-label="Reset zoom">Reset</button>
                <button type="button" onClick={() => setImageZoom((zoom) => Math.min(2.5, Number((zoom + 0.25).toFixed(2))))} disabled={imageZoom >= 2.5} aria-label="Zoom in"><Plus size={16}/></button>
              </div>
            )}
            {discount != null && discount > 0 && <span className="product-detail__discount">-{discount}%</span>}
          </div>
        </div>

        <div className="product-detail__summary">
          <Link className="product-detail__category" href={`/products?category=${product.categorySlug}`}>{product.categoryName}</Link>
          {product.brand?.trim() && <p className="product-detail__brand">{product.brand}</p>}
          <h1 title={product.name}>{product.name}</h1>
          {rating != null && <div className="product-detail__rating"><span aria-hidden="true">★</span><strong>{rating.toFixed(1)}</strong><a href="#product-reviews">{reviews.toLocaleString("en-NG")} reviews</a></div>}
          {product.shortDescription?.trim() && <p className="product-detail__description">{product.shortDescription}</p>}
          <div className="product-detail__price-row">
            <span className="product-detail__price-label">Price:</span>
            <strong>₦{product.price.toLocaleString("en-NG")}</strong>
            {product.compareAtPrice != null && product.compareAtPrice > product.price && <del>₦{product.compareAtPrice.toLocaleString("en-NG")}</del>}
            {discount != null && discount > 0 && <span className="product-detail__discount-badge">{discount}% off</span>}
          </div>
          <div className="product-detail__buying-points">
            <div><CheckCircle2 size={16}/><span>{product.stockStatus === "in-stock" ? "Available to add to your basket" : product.stockStatus === "low-stock" ? "Limited availability" : "Currently unavailable"}</span></div>
            <div><Truck size={16}/><span>Delivery availability and fees are confirmed for your address at checkout <Link href="/cart?step=2">Check delivery options</Link></span></div>
            <div><RotateCcw size={16}/><span>Seven-day return window for eligible delivered items <Link href="/account?section=returns">View returns</Link></span></div>
          </div>

          {product.colors.length > 0 && (
            <fieldset className="product-detail__options">
              <legend>Colour: <strong>{selectedColor}</strong></legend>
              <div className="product-detail__swatches">
                {product.colors.map((color) => (
                  <button key={color} type="button" className={selectedColor === color ? "is-selected" : ""} onClick={() => { setSelectedColor(color); setActiveImage(0); setImageZoom(1); }} aria-label={`Select ${color}`} aria-pressed={selectedColor === color}>
                    <span>{color}</span>
                  </button>
                ))}
              </div>
            </fieldset>
          )}
          {product.sizes.length > 0 && <div className="product-detail__size-list"><span>Available sizes</span><div>{product.sizes.map((size) => <span key={size}>{size}</span>)}</div></div>}

          <div className="product-detail__stock-row">
            <div className="product-detail__quantity">
              <span>Quantity</span>
              <div>
                <button type="button" aria-label="Decrease quantity" onClick={() => setQuantity((value) => Math.max(1, value - 1))}><Minus size={16}/></button>
                <strong aria-live="polite">{quantity}</strong>
                <button type="button" aria-label="Increase quantity" disabled={product.availableQuantity != null && quantity >= product.availableQuantity} onClick={() => setQuantity((value) => value + 1)}><Plus size={16}/></button>
              </div>
            </div>
            <span className={`product-detail__stock product-detail__stock--${product.stockStatus}`}><PackageCheck size={17}/>{stockLabel}</span>
          </div>
          <div className="product-detail__actions">
            <button type="button" className="product-detail__add" onClick={addProduct} disabled={product.stockStatus === "out-of-stock"}><ShoppingCart size={19}/>Add to Cart</button>
            <button type="button" className={`product-detail__wishlist ${saved ? "is-saved" : ""}`} onClick={() => void toggleWishlist()} disabled={savingWishlist} aria-label={saved ? "Remove from wishlist" : "Add to wishlist"} aria-pressed={saved}><Heart size={21} fill={saved ? "currentColor" : "none"}/></button>
          </div>

    
        </div>
      </div>

      <div className="product-detail__information">
        <div className="product-detail__tabs" role="tablist" aria-label="Product information">
          <button type="button" role="tab" aria-selected={activeTab === "overview"} onClick={() => setActiveTab("overview")}>Overview</button>
          <button type="button" role="tab" aria-selected={activeTab === "details"} onClick={() => setActiveTab("details")}>Product details</button>
          <button id="product-reviews" type="button" role="tab" aria-selected={activeTab === "reviews"} onClick={() => setActiveTab("reviews")}>Reviews ({reviews})</button>
        </div>
        <div className="product-detail__tab-panel" role="tabpanel">
          {activeTab === "overview" && <><h2>Overview</h2>{product.description?.trim() ? <p>{product.description}</p> : <p className="product-detail__empty-description">No product description has been provided.</p>}</>}
          {activeTab === "details" && <><h2>Product details</h2><dl>{(product.specifications?.length ? product.specifications : product.brand ? [{name:"Brand",value:product.brand}] : []).map((item,index)=><div key={`${item.name}-${index}`}><dt>{item.name}</dt><dd>{item.value}</dd></div>)}<div><dt>Category</dt><dd>{product.categoryName}</dd></div><div><dt>SKU</dt><dd>{product.sku}</dd></div><div><dt>Availability</dt><dd>{stockLabel}</dd></div></dl></>}
          {activeTab === "reviews" && <><h2>Customer reviews</h2>{reviewSummary.totalReviews > 0 ? <div className="product-detail__review-summary"><strong aria-label={`Average rating: ${reviewSummary.averageRating.toFixed(1)} out of 5`}>★ {reviewSummary.averageRating.toFixed(1)} / 5</strong><span>Based on {reviewSummary.totalReviews.toLocaleString("en-NG")} approved {reviewSummary.totalReviews === 1 ? "review" : "reviews"}.</span></div> : <div className="product-detail__review-empty"><strong>Be the first to share your experience.</strong><p>There are no approved reviews for this product yet. If you have purchased and received it, you can share an honest review below.</p></div>}{reviewsData.map((review) => <article key={review.id} className="product-detail__review"><div className="product-detail__review-heading"><span className="product-detail__review-avatar" aria-hidden="true">{review.customerName.trim().charAt(0).toUpperCase() || "C"}</span><div className="product-detail__review-author"><strong>{review.customerName} · {"★".repeat(review.rating)}{"☆".repeat(5-review.rating)}</strong><small>{new Intl.DateTimeFormat("en-NG",{day:"numeric",month:"short",year:"numeric"}).format(new Date(review.createdAt))}{review.verifiedPurchase ? " · Verified purchase" : ""}</small></div></div>{review.title && <h3>{review.title}</h3>}<p>{review.comment}</p></article>)}{reviewMessage && <p role="status">{reviewMessage}</p>}{reviewEligibilityState === "checking" ? <p>Checking whether your order is eligible for a review…</p> : reviewEligibilityState === "error" ? <div className="product-detail__review-login"><p>We couldn&apos;t verify your purchase right now. Your review access has not been denied. Please try again.</p><button type="button" onClick={() => void loadReviewEligibility()}>Check review eligibility again</button></div> : reviewEligibility.canReview || reviewEligibility.existingReview ? <form onSubmit={submitReview} className="product-detail__review-form"><h3>{reviewEligibility.existingReview ? "Update your review" : "Write a review"}</h3><label>Rating<select value={reviewRating} onChange={(event) => setReviewRating(Number(event.target.value))}>{[5,4,3,2,1].map((value)=><option key={value} value={value}>{value} out of 5</option>)}</select></label><label>Title (optional)<input maxLength={120} value={reviewTitle} onChange={(event)=>setReviewTitle(event.target.value)}/></label><label>Your review<textarea required minLength={3} maxLength={5000} value={reviewComment} onChange={(event)=>setReviewComment(event.target.value)}/></label><button type="submit" disabled={reviewSubmitting || reviewComment.trim().length<3}>{reviewSubmitting ? "Submitting..." : reviewEligibility.existingReview ? "Update review" : "Submit review"}</button></form> : (reviewAuthState === "checking" ? <p>Checking your review eligibility…</p> : reviewAuthState === "guest" ? <><p>Sign in with the account used for your purchase to check whether you can review this product. Reviews are available after payment succeeds and the order has been fully delivered.</p><Link href={`/login?redirect=${encodeURIComponent(`/products/${product.slug ?? product.id}#product-reviews`)}`} className="product-detail__review-login">Sign in to review</Link></> : <div className="product-detail__review-login"><p>{reviewEligibility.hasVerifiedPurchase ? "Your purchase is recorded, but delivery of the full ordered quantity has not yet been confirmed." : "You can review this product after a successful payment and delivery of the full ordered quantity."} If you have completed an eligible purchase, check again below.</p><button type="button" onClick={() => void loadReviewEligibility()}>Check review eligibility</button></div>)}</>}
        </div>
      </div>

      {recommendations.length > 0 && (
        <section className="product-recommendations" aria-labelledby="product-recommendations-title">
          <div className="product-recommendations__heading">
            <div>
              <h2 id="product-recommendations-title">You might also like</h2>
              <p>More products selected for you.</p>
            </div>
            <Link href={`/products?category=${product.categorySlug}`}>View all <span aria-hidden="true">→</span></Link>
          </div>
          <div className="product-recommendations__grid">
            {recommendations.map((recommendedProduct) => (
              <ProductCard key={recommendedProduct.id} product={recommendedProduct} variant="catalogue" />
            ))}
          </div>
        </section>
      )}
    </section>
  );
};

export default ProductDetailsClient;
