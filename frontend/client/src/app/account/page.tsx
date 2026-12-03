"use client";

import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Bell, ChevronRight, CircleUserRound, ClipboardList, CreditCard,
  Headset, Heart, LogOut, MapPin, Package, RotateCcw, ShieldCheck, ShoppingBag,
  ShoppingBasket, Truck, UserRound, Wallet, Gift, Plus, Trash2,
  MessageSquare, CheckCircle2, FileText, Settings2, Star,
} from "lucide-react";
import {
  DemoAddress, DemoCustomer, DemoTicket, createDemoTicket, deleteDemoAddress,
  demoProducts, getDemoAddresses, getDemoRewards, getDemoRecentlyViewed, saveDemoWishlistAlerts,
  getDemoTickets, getDemoTransactions, getDemoUnreadCount, getDemoReviews,
  logoutDemoCustomer, saveDemoAddress, saveDemoReview, toggleDemoWishlist, 
} from "@/lib/demo-account";
import { ApiError, apiRequest, clearAuthTokens, hasAuthSession } from "@/lib/api/client";
import ReturnsPanel from "@/components/ReturnsPanel";

type CustomerProfileResponse = {
  user: { id: string; firstName: string; lastName: string; email: string; phone: string | null; createdAt: string };
};
type LiveOrder = {
  id: string;
  orderNumber: string;
  status: string;
  totalAmount: number | string;
  currency: string;
  createdAt: string;
  items: Array<{ id: string; productName: string; quantity: number; variantName: string | null }>;
  payments: Array<{ id: string; provider: string; status: string; amount: number | string; currency: string; paidAt: string | null; createdAt: string }>;
  fulfillment: null | { status: string; startedAt: string | null; completedAt: string | null; packages: Array<{ id: string; trackingNumber: string | null; status: string; delivery: null | { status: string; shippedAt: string | null; deliveredAt: string | null } }> };
};
type CustomerOrdersResponse = { orders: LiveOrder[]; pagination: { page: number; limit: number; total: number; totalPages: number } };
type WishlistProduct = { id:string; name:string; slug:string; basePrice:string; image:{url:string;altText:string|null}|null; isAvailable:boolean; variants:Array<{id:string;name:string;price:string;isAvailable:boolean}> };
type CustomerWishlistResponse = { wishlist: { items: Array<{ id:string; addedAt:string; product:WishlistProduct }>; itemCount:number } };
type CustomerWarrantyResponse = { claims:Array<{id:string;claimNumber:string;status:string;issue:string;description:string|null;quantity:number;submittedAt:string;resolvedAt:string|null;orderItem:{productName:string;variantName:string|null;sku:string|null;order:{id:string;orderNumber:string}}}>; pagination:{total:number;page:number;limit:number;totalPages:number} };
type CustomerNotificationsResponse = { notifications:Array<{id:string;category:string;title:string;body:string;actionUrl:string|null;readAt:string|null;createdAt:string}>; unreadCount:number; pagination:{total:number;page:number;pageSize:number;totalPages:number} };
type CustomerNotificationPreferencesResponse = { preferences:Array<{category:string;inAppEnabled:boolean;emailEnabled:boolean;mandatory:{inApp:boolean;email:boolean}}> };

const sections=[
 {id:"overview",label:"Overview",icon:CircleUserRound},
 {id:"orders",label:"My Orders",icon:ClipboardList},
 {id:"payments",label:"Payments & Wallet",icon:Wallet},
 {id:"addresses",label:"Addresses",icon:MapPin},
 {id:"saved",label:"Saved Items",icon:Heart},
 {id:"returns",label:"Returns & Refunds",icon:RotateCcw},
 {id:"warranty",label:"Warranty",icon:ShieldCheck},
 {id:"reviews",label:"My Reviews",icon:Star},
 {id:"rewards",label:"Rewards",icon:Gift},
 {id:"notifications",label:"Notifications",icon:Bell},
 {id:"support",label:"Help & Support",icon:Headset},
 {id:"settings",label:"Account Settings",icon:Settings2},
];
const tabs=[{id:"all",label:"All Orders"},{id:"processing",label:"In progress"},{id:"shipped",label:"Shipped"},{id:"delivered",label:"Delivered"},{id:"cancelled",label:"Cancelled"}] as const;
type Tab=typeof tabs[number]["id"];
const group=(s:string):Tab=>s==="CANCELLED"?"cancelled":s==="COMPLETED"?"delivered":s==="FULFILLED"?"shipped":"processing";
const statusLabel=(s:string)=>s==="COMPLETED"?"Delivered":s==="FULFILLED"?"Shipped":s==="CANCELLED"?"Cancelled":"Processing";
const money=(n:number|string,currency="NGN")=>new Intl.NumberFormat("en-NG",{style:"currency",currency,maximumFractionDigits:0}).format(Number(n));
const date=(s:string)=>new Intl.DateTimeFormat("en-NG",{day:"numeric",month:"short",year:"numeric"}).format(new Date(s));

export default function AccountPage(){
 const [customer,setCustomer]=useState<DemoCustomer|null>(null),[section,setSection]=useState("overview"),[tab,setTab]=useState<Tab>("all"),[ready,setReady]=useState(false),[accountMenuOpen,setAccountMenuOpen]=useState(false);
 const [liveOrders,setLiveOrders]=useState<LiveOrder[]>([]),[ordersTotal,setOrdersTotal]=useState(0),[wishlistCount,setWishlistCount]=useState(0),[accountError,setAccountError]=useState("");
 const [liveWishlist,setLiveWishlist]=useState<WishlistProduct[]>([]),[warrantyClaims,setWarrantyClaims]=useState<CustomerWarrantyResponse["claims"]>([]),[notifications,setNotifications]=useState<CustomerNotificationsResponse["notifications"]>([]),[unreadCount,setUnreadCount]=useState(0),[notificationPreferences,setNotificationPreferences]=useState<CustomerNotificationPreferencesResponse["preferences"]>([]);
 const [addresses,setAddresses]=useState<DemoAddress[]>([]),[tickets,setTickets]=useState<DemoTicket[]>([]),[wishlist,setWishlist]=useState<string[]>([]),[alerts,setAlerts]=useState({priceDrops:true,backInStock:true}),[reviewOrder,setReviewOrder]=useState(""),[rating,setRating]=useState(5),[review,setReview]=useState(""),[notice,setNotice]=useState("");
 const [ticketForm,setTicketForm]=useState({subject:"",orderNumber:"",category:"Order enquiry",message:""});
 const [addressForm,setAddressForm]=useState({label:"",recipient:"",phone:"",street:"",area:"",city:"",state:"FCT",default:false});
 const [showAddressForm,setShowAddressForm]=useState(false);
 const [profileForm,setProfileForm]=useState({firstName:"",lastName:"",email:"",phone:""});
 useEffect(()=>{
  let active=true;
  setWishlist([]);
  const requestedSection=new URLSearchParams(window.location.search).get("section");
  if(requestedSection&&sections.some(x=>x.id===requestedSection))setSection(requestedSection);

  const initializeAccount=async()=>{
    if(hasAuthSession()){
      try{
        const response=await apiRequest<CustomerProfileResponse>("/auth/me",{authenticated:true});
        if(!active)return;
        const user=response.user;
        const liveCustomer:DemoCustomer={id:user.id,firstName:user.firstName,lastName:user.lastName,email:user.email,phone:user.phone??"",createdAt:user.createdAt};
        setCustomer(liveCustomer);
        setProfileForm({firstName:liveCustomer.firstName,lastName:liveCustomer.lastName,email:liveCustomer.email,phone:liveCustomer.phone});
        const [orderResult,wishlistResult,warrantyResult,notificationResult,preferenceResult]=await Promise.allSettled([
          apiRequest<CustomerOrdersResponse>("/orders?page=1&limit=50",{authenticated:true}),
          apiRequest<CustomerWishlistResponse>("/wishlist",{authenticated:true}),
          apiRequest<CustomerWarrantyResponse>("/warranty-claims?page=1&limit=50",{authenticated:true}),
          apiRequest<CustomerNotificationsResponse>("/notifications?page=1&pageSize=50",{authenticated:true}),
          apiRequest<CustomerNotificationPreferencesResponse>("/notifications/preferences",{authenticated:true}),
        ]);
        if(!active)return;
        if(orderResult.status==="fulfilled"){
          setLiveOrders(orderResult.value.orders??[]);
          setOrdersTotal(orderResult.value.pagination?.total??orderResult.value.orders?.length??0);
        }else{
          setNotice("Your profile loaded, but order history is temporarily unavailable. Please refresh to try again.");
        }
        if(wishlistResult.status==="fulfilled"){
          const items=wishlistResult.value.wishlist?.items??[];
          setLiveWishlist(items.map(item=>item.product));
          setWishlistCount(wishlistResult.value.wishlist?.itemCount??items.length);
        }else setNotice("Your saved items are temporarily unavailable.");
        if(warrantyResult.status==="fulfilled")setWarrantyClaims(warrantyResult.value.claims??[]);
        if(notificationResult.status==="fulfilled"){
          setNotifications(notificationResult.value.notifications??[]);
          setUnreadCount(notificationResult.value.unreadCount??0);
        }
        if(preferenceResult.status==="fulfilled")setNotificationPreferences(preferenceResult.value.preferences??[]);
      }catch(error){
        if(!active)return;
        if(error instanceof ApiError && (error.status===401 || error.status===403)) clearAuthTokens();
        setCustomer(null);
        setAccountError(error instanceof Error ? error.message : "Your account could not be loaded. Please sign in again.");
      }
    }else{
      setCustomer(null);
    }
    if(active)setReady(true);
  };
  void initializeAccount();
  return()=>{active=false};
},[]);
 const orders=liveOrders,transactions=orders.flatMap(order=>order.payments.map(payment=>({...payment,orderNumber:order.orderNumber}))).sort((a,b)=>new Date(b.createdAt).getTime()-new Date(a.createdAt).getTime()),rewards=getDemoRewards(),reviews=getDemoReviews();
 const filtered=useMemo(()=>tab==="all"?orders:orders.filter(o=>group(o.status)===tab),[tab,orders]);
 const activeOrder=orders.find(o=>["PENDING","CONFIRMED","PROCESSING","PARTIALLY_FULFILLED","FULFILLED"].includes(o.status));
 const unread=unreadCount,totalSaved=wishlistCount;
 const signOut=()=>{clearAuthTokens();logoutDemoCustomer();window.location.assign("/login")};
 const go=(s:string)=>{setSection(s);setNotice("");setAccountMenuOpen(false);};
 function submitTicket(e:FormEvent){e.preventDefault();if(!ticketForm.subject.trim()||!ticketForm.message.trim())return;createDemoTicket(ticketForm);setTickets(getDemoTickets());setTicketForm({subject:"",orderNumber:"",category:"Order enquiry",message:""});setNotice("Your demo support request has been created. Reference details are shown below.");}
 function submitAddress(e:FormEvent){e.preventDefault();const a:DemoAddress={...addressForm,id:`addr-${Date.now()}`};saveDemoAddress(a);setAddresses(getDemoAddresses());setShowAddressForm(false);setAddressForm({label:"",recipient:customer?.firstName+" "+customer?.lastName,phone:customer?.phone||"",street:"",area:"",city:"",state:"FCT",default:false});setNotice("Demo address saved in this browser.");}
 async function submitProfile(e:FormEvent){e.preventDefault();if(!customer)return;try{const response=await apiRequest<CustomerProfileResponse>("/customer/profile",{method:"PATCH",authenticated:true,body:{firstName:profileForm.firstName,lastName:profileForm.lastName,phone:profileForm.phone||null}});const user=response.user;const next={...customer,firstName:user.firstName,lastName:user.lastName,phone:user.phone??""};setCustomer(next);setProfileForm({...profileForm,...next});setNotice("Your profile has been updated.");}catch(error){setNotice(error instanceof Error?error.message:"Profile update failed. Please try again.");}}
 function submitReview(e:FormEvent){e.preventDefault();if(!reviewOrder||!review.trim())return;saveDemoReview({orderNumber:reviewOrder,rating,comment:review});setReview("");setReviewOrder("");setNotice("Your sample review has been saved locally.");}
 if(!ready)return <div className="account-page"><div className="account-state"><span className="account-spinner"/><p>Opening your account…</p></div></div>;
 if(!customer)return <div className="account-page"><div className="account-auth-required"><CircleUserRound size={42}/><h2>Welcome to your ClickClickBuy account</h2><p>{accountError||"Sign in to view your orders, saved items and account details."}</p><Link href="/login">Sign In</Link><small>New to ClickClickBuy? <Link href="/register">Create an account</Link></small></div></div>;
 const statusPill=(o:LiveOrder)=><span className={`account-status account-status--${group(o.status)}`}>{statusLabel(o.status)}</span>;
 const orderRow=(o:LiveOrder)=><article className="account-order-card account-order-card--full" key={o.id}><div className="account-order-card__identity"><strong>{o.orderNumber}</strong><time>{date(o.createdAt)}</time><small>{o.items.reduce((n,i)=>n+i.quantity,0)} items</small></div><div className="account-order-card__products">{o.items.slice(0,3).map(i=><div className="account-order-product account-order-product--image" key={i.id}><Package size={22}/></div>)}</div>{statusPill(o)}<div className="account-order-card__total"><strong>{money(o.totalAmount,o.currency)}</strong><Link href={`/track-order?order=${encodeURIComponent(o.orderNumber)}`}>Details <ChevronRight size={13}/></Link></div></article>;
 return <div className="account-page"><div className="account-page__layout">
  <aside className="account-sidebar" aria-label="Account navigation"><div className="account-sidebar__heading"><ShoppingBag size={19}/><strong>My Account</strong></div><button type="button" className="account-mobile-menu-trigger" aria-expanded={accountMenuOpen} aria-controls="account-section-navigation" onClick={()=>setAccountMenuOpen(v=>!v)}><span><span className="account-mobile-menu-current">CURRENT SECTION</span><strong>{sections.find(item=>item.id===section)?.label??"Overview"}</strong></span><ChevronRight size={18} className={accountMenuOpen?"is-open":""}/></button><nav id="account-section-navigation" className={accountMenuOpen?"is-mobile-open":""}>{sections.map(({id,label,icon:Icon})=><button key={id} type="button" onClick={()=>go(id)} className={`account-sidebar__link ${section===id?"is-active":""}`} aria-current={section===id?"page":undefined}><Icon size={18}/><span>{label}</span>{id==="notifications"&&<b className="account-nav-count">{unread}</b>}</button>)}</nav><button type="button" className="account-sidebar__link account-sidebar__signout" onClick={signOut}><LogOut size={18}/><span>Sign Out</span></button></aside>
  <main className="account-content">
   {hasAuthSession()&&(
    <div className="account-demo-notice" role="status">Your profile, order history, wishlist count and Returns &amp; Refunds are connected to your customer account. Other sections are still previews.</div>
   )}
   {notice&&<div className="account-demo-notice" role="status"><CheckCircle2 size={16}/>{notice}<button onClick={()=>setNotice("")} aria-label="Dismiss">×</button></div>}
   {section==="overview"&&<>
    <div className="account-welcome"><div><p className="account-welcome__eyebrow">YOUR CLICKCLICKBUY ACCOUNT</p><h2>Welcome back, {customer.firstName}</h2><p>Your shopping, orders and account details — all in one place.</p><div className="account-welcome-actions"><button onClick={()=>go("orders")}>Track an order <ChevronRight size={14}/></button><Link href="/products">Continue shopping <ChevronRight size={14}/></Link></div></div><div className="account-welcome__avatar"><UserRound size={27}/></div></div>
    <div className="account-profile-strip"><div><span>Signed in as</span><strong>{customer.email}</strong></div><div><span>Member since</span><strong>{new Intl.DateTimeFormat("en-NG",{month:"long",year:"numeric"}).format(new Date(customer.createdAt))}</strong></div><span className="account-demo-tag">Live account</span></div>
    <div className="account-summary-grid">
     <button onClick={()=>go("orders")} className="account-summary-card"><span className="account-summary-icon is-blue"><Package size={21}/></span><span>Total orders</span><strong>{ordersTotal}</strong><small>Order history <ChevronRight size={13}/></small></button>
     <button onClick={()=>go("orders")} className="account-summary-card"><span className="account-summary-icon is-amber"><Truck size={21}/></span><span>Orders in progress</span><strong>{orders.filter(o=>["PENDING","CONFIRMED","PROCESSING","PARTIALLY_FULFILLED","FULFILLED"].includes(o.status)).length}</strong><small>Track purchases <ChevronRight size={13}/></small></button>
     <button onClick={()=>go("orders")} className="account-summary-card"><span className="account-summary-icon is-green"><CheckCircle2 size={21}/></span><span>Delivered</span><strong>{orders.filter(o=>o.status==="COMPLETED").length}</strong><small>Past deliveries <ChevronRight size={13}/></small></button>
     <button onClick={()=>go("saved")} className="account-summary-card"><span className="account-summary-icon is-rose"><Heart size={21}/></span><span>Saved items</span><strong>{totalSaved}</strong><small>Your wishlist <ChevronRight size={13}/></small></button>
    </div>
    {activeOrder?<section className="account-tracking-panel"><div className="account-tracking-heading"><div><span className="account-section-kicker">YOUR ACTIVE ORDER</span><h3>{activeOrder.orderNumber} · {activeOrder.items.map(i=>i.productName).join(", ")}</h3><p>{money(activeOrder.totalAmount,activeOrder.currency)} · {activeOrder.fulfillment?.status??"Awaiting fulfilment update"}</p></div>{statusPill(activeOrder)}</div><div className="account-tracking-footer"><span><Package size={15}/>{activeOrder.fulfillment?.packages?.length??0} fulfilment packages</span><Link href={`/track-order?order=${encodeURIComponent(activeOrder.orderNumber)}`}>View tracking <ChevronRight size={14}/></Link></div></section>:<section className="account-tracking-panel account-no-active"><Package size={23}/><strong>No orders currently in progress</strong><span>Your active delivery updates will appear here after checkout.</span><Link href="/products">Explore products</Link></section>}
    <div className="account-overview-columns"><section className="account-overview-panel"><div className="account-panel-heading"><div><h3>Recent purchases</h3><p>Products and order status</p></div><button onClick={()=>go("orders")}>View all <ChevronRight size={14}/></button></div>{orders.slice(0,3).map(o=><div className="account-recent-order account-recent-order--detailed" key={o.id}><div className="account-recent-order__product"><span className="account-product-thumb"><Package size={20}/></span><div><strong>{o.items.map(i=>i.productName).join(", ")}</strong><span>{o.orderNumber} · {date(o.createdAt)} · {o.items.reduce((n,i)=>n+i.quantity,0)} items</span></div></div><div className="account-recent-order__meta">{statusPill(o)}<strong>{money(o.totalAmount,o.currency)}</strong><Link href={`/track-order?order=${encodeURIComponent(o.orderNumber)}`}>Details <ChevronRight size={12}/></Link></div></div>)}</section>
    <section className="account-overview-panel"><div className="account-panel-heading"><div><h3>Quick access</h3><p>Help and manage your account</p></div></div><div className="account-quick-links"><button onClick={()=>go("addresses")}><MapPin size={18}/><span>Manage addresses</span><ChevronRight size={15}/></button><button onClick={()=>go("saved")}><Heart size={18}/><span>Saved items</span><ChevronRight size={15}/></button><button onClick={()=>go("payments")}><Wallet size={18}/><span>Payment history</span><ChevronRight size={15}/></button><button onClick={()=>go("support")}><Headset size={18}/><span>Customer support</span><ChevronRight size={15}/></button><Link href="/products"><ShoppingBasket size={18}/><span>Continue shopping</span><ChevronRight size={15}/></Link></div></section></div>
    <section className="account-overview-panel account-recommendations"><div className="account-panel-heading"><div><h3>Discover more for you</h3><p>Sample picks to explore in the storefront</p></div><Link href="/products">Shop all <ChevronRight size={14}/></Link></div><div className="account-recommendation-grid">{demoProducts.slice(0,4).map(p=><Link href="/products" className="account-recommendation-card" key={p.id}><div><Image src={p.image} alt={p.name} width={120} height={100}/></div><span>{p.tag}</span><strong>{p.name}</strong><b>{money(p.price)}</b></Link>)}</div></section>
    <section className="account-reassurance"><div><ShieldCheck size={21}/><strong>Need a hand with an order?</strong><span>Get help with payments, delivery, returns or product issues.</span></div><button onClick={()=>go("support")}>Visit Help & Support <ChevronRight size={14}/></button></section><section className="account-overview-panel account-recommendations"><div className="account-panel-heading"><div><h3>Recently viewed</h3><p>Pick up where you left off</p></div><Link href="/products">Browse products <ChevronRight size={14}/></Link></div><div className="account-recommendation-grid">{getDemoRecentlyViewed().map(p=><Link href="/products" className="account-recommendation-card" key={p.id}><div><Image src={p.image} alt={p.name} width={120} height={100}/></div><span>Recently viewed</span><strong>{p.name}</strong><b>{money(p.price)}</b></Link>)}</div></section>
   </>}
   {section==="orders"&&<section className="account-feature-page"><div className="account-content__heading"><div><h2>My Orders</h2><p>Every purchase, with its payment and delivery status.</p></div><span className="account-order-count">{ordersTotal} orders</span></div><div className="account-order-tabs" role="tablist" aria-label="Filter orders">{tabs.map(t=><button key={t.id} role="tab" aria-selected={tab===t.id} onClick={()=>setTab(t.id)}>{t.label}</button>)}</div>{filtered.length? <div className="account-order-list">{filtered.map(orderRow)}</div>:<div className="account-feature-empty"><Package size={28}/><strong>No orders in this category</strong><span>Try another filter or browse our products.</span><Link href="/products">Browse products</Link></div>}</section>}
   {section==="payments"&&<section className="account-feature-page"><h2>Payments & Wallet</h2><p>Payment records returned with your authenticated order history.</p><div className="account-wallet-summary"><div><Wallet size={22}/><span>Successful payments</span><strong>{money(transactions.filter(t=>t.status==="SUCCESS").reduce((n,t)=>n+Number(t.amount),0))}</strong></div><div><CreditCard size={22}/><span>Recorded transactions</span><strong>{transactions.length}</strong></div></div><h3 className="account-subheading">Transaction history</h3><div className="account-table-wrap"><table className="account-data-table"><thead><tr><th>Payment</th><th>Order</th><th>Date</th><th>Provider</th><th>Amount</th><th>Status</th></tr></thead><tbody>{transactions.map(t=><tr key={t.id}><td>{t.id}</td><td>{t.orderNumber}</td><td>{date(t.createdAt)}</td><td>{t.provider}</td><td>{money(t.amount,t.currency)}</td><td><span className={`account-status account-status--${t.status==="SUCCESS"?"delivered":t.status==="PENDING"?"processing":"cancelled"}`}>{t.status.replaceAll("_"," ")}</span></td></tr>)}</tbody></table></div><p className="account-demo-caption">These are payment records associated with your own orders. Refund information is not inferred from payment status.</p></section>}
   {section==="addresses"&&<section className="account-feature-page"><div className="account-content__heading"><div><h2>Delivery addresses</h2><p>Keep your delivery details ready for checkout.</p></div><button className="account-primary-button" onClick={()=>setShowAddressForm(v=>!v)}><Plus size={15}/> Add address</button></div><div className="account-address-grid">{addresses.map(a=><article className="account-address-card" key={a.id}><div className="account-address-top"><strong>{a.label}</strong>{a.default&&<span className="account-default-tag">Default address</span>}<>{!a.default&&<button onClick={()=>{saveDemoAddress({...a,default:true});setAddresses(getDemoAddresses())}} aria-label={`Set ${a.label} as default`}>Set default</button>}<button onClick={()=>{deleteDemoAddress(a.id);setAddresses(getDemoAddresses())}} aria-label={`Delete ${a.label} address`}><Trash2 size={15}/></button></></div><b>{a.recipient}</b><span>{a.phone}</span><span>{a.street}, {a.area}</span><span>{a.city}, {a.state}, Nigeria</span></article>)}</div>{showAddressForm&&<form className="account-form-card" onSubmit={submitAddress}><h3>Add a delivery address</h3><div className="account-form-grid"><label>Address label<input required value={addressForm.label} onChange={e=>setAddressForm({...addressForm,label:e.target.value})} placeholder="Home, Office..."/></label><label>Recipient name<input required value={addressForm.recipient} onChange={e=>setAddressForm({...addressForm,recipient:e.target.value})}/></label><label>Phone number<input required value={addressForm.phone} onChange={e=>setAddressForm({...addressForm,phone:e.target.value})}/></label><label>Street address<input required value={addressForm.street} onChange={e=>setAddressForm({...addressForm,street:e.target.value})}/></label><label>Area / landmark<input required value={addressForm.area} onChange={e=>setAddressForm({...addressForm,area:e.target.value})}/></label><label>City<input required value={addressForm.city} onChange={e=>setAddressForm({...addressForm,city:e.target.value})}/></label><label>State<input required value={addressForm.state} onChange={e=>setAddressForm({...addressForm,state:e.target.value})}/></label></div><label className="account-check-label"><input type="checkbox" checked={addressForm.default} onChange={e=>setAddressForm({...addressForm,default:e.target.checked})}/> Set as default address</label><div className="account-form-actions"><button type="button" onClick={()=>setShowAddressForm(false)}>Cancel</button><button className="account-primary-button">Save address</button></div></form>}<p className="account-demo-caption">Address changes are saved in this browser for prototype testing.</p></section>}
   {section==="saved"&&<section className="account-feature-page"><h2>Saved Items</h2><p>Keep products you love close by. Remove items or continue shopping.</p><div className="account-saved-grid">{liveWishlist.map(product=><article className="account-saved-card" key={product.id}><div className="account-saved-art">{product.image?.url?<Image src={product.image.url} alt={product.image.altText??product.name} width={130} height={110} unoptimized/>:<Package size={34}/>}</div><strong>{product.name}</strong><span>{money(product.basePrice)}</span><span>{product.isAvailable?"In stock":"Currently unavailable"}</span><Link href={`/products/${product.slug}`}>View product</Link><button onClick={()=>void removeSavedItem(product.id)}><Heart size={14} fill="currentColor"/> Remove from saved</button></article>)}</div>{liveWishlist.length===0&&<div className="account-feature-empty"><Heart size={28}/><strong>Your wishlist is empty</strong><Link href="/products">Discover products</Link></div>}<p className="account-demo-caption">Saved products are loaded from your authenticated wishlist. Wishlist alerts are not currently supported by the backend.</p></section>}
   {section==="returns"&&<ReturnsPanel/>}
   {section==="warranty"&&<section className="account-feature-page"><h2>Warranty</h2><p>Your warranty claims and their latest status.</p><div className="account-policy-callout"><ShieldCheck size={22}/><div><strong>Keep your proof of purchase</strong><span>Warranty eligibility depends on the purchased item and its active coverage period.</span></div></div>{warrantyClaims.length?<div className="account-order-list">{warrantyClaims.map(claim=><article className="account-ticket-card" key={claim.id}><div><strong>{claim.claimNumber} · {claim.orderItem.productName}</strong><span>{claim.orderItem.order.orderNumber} · Qty {claim.quantity} · {claim.issue}</span><small>Submitted {date(claim.submittedAt)}{claim.resolvedAt?" · Resolved "+date(claim.resolvedAt):""}</small>{claim.description&&<p>{claim.description}</p>}</div><span className="account-status account-status--processing">{claim.status.replaceAll("_"," ")}</span></article>)}</div>:<div className="account-feature-empty"><ShieldCheck size={28}/><strong>No warranty claims yet</strong><span>When you submit a claim for an eligible delivered purchase, it will appear here.</span></div>}</section>}
   {section==="reviews"&&<section className="account-feature-page"><h2>My Reviews</h2><p>Share feedback about products from your previous purchases.</p><form className="account-form-card" onSubmit={submitReview}><h3>Write a sample product review</h3><label>Purchased order<select required value={reviewOrder} onChange={e=>setReviewOrder(e.target.value)}><option value="">Choose an order</option>{orders.filter(o=>o.status==="COMPLETED").map(o=><option key={o.id} value={o.orderNumber}>{o.orderNumber} · {o.items[0].productName}</option>)}</select></label><label>Your rating<select value={rating} onChange={e=>setRating(Number(e.target.value))}>{[5,4,3,2,1].map(n=><option key={n} value={n}>{n} out of 5 stars</option>)}</select></label><label>Your review<textarea required rows={4} value={review} onChange={e=>setReview(e.target.value)} placeholder="What did you think about the product?"/></label><button className="account-primary-button">Save demo review</button></form><div className="account-saved-reviews">{reviews.map((r,i)=><article className="account-ticket-card" key={i}><div><strong>{r.orderNumber} · {r.rating}/5 stars</strong><span>{r.comment}</span></div><span className="account-demo-tag">Local draft</span></article>)}</div><p className="account-demo-caption">Reviews are stored locally for this prototype and are not published to the storefront.</p></section>}
   {section==="rewards"&&<section className="account-feature-page"><h2>Rewards</h2><p>A preview of how a future ClickClickBuy loyalty programme could work.</p><div className="account-rewards-card"><Gift size={28}/><span>YOUR DEMO REWARDS BALANCE</span><strong>{rewards.points} points</strong><b>{rewards.tier}</b><div><i style={{width:`${(rewards.points/(rewards.points+rewards.pointsToNextTier))*100}%`}}/></div><small>{rewards.pointsToNextTier} more points to the next sample tier: {rewards.nextTier}</small></div><div className="account-policy-callout"><ShieldCheck size={20}/><div><strong>Rewards programme preview</strong><span>These points and tiers are illustrative. No real points, discounts or redemption value are currently awarded.</span></div></div><h3 className="account-subheading">Member benefits we are exploring</h3><div className="account-support-options"><article><Gift size={20}/><strong>Member-only offers</strong><span>Preview of exclusive promotions for returning customers.</span></article><article><Heart size={20}/><strong>Shopping rewards</strong><span>Potential benefits for eligible purchases.</span></article><article><MessageSquare size={20}/><strong>Refer a friend</strong><span>Referral rewards are a future concept and are not active.</span></article></div><p className="account-demo-caption">No referral links, rewards or promotional entitlements are active in this prototype. Programme rules will be published before launch.</p></section>}
   {section==="notifications"&&<section className="account-feature-page"><h2>Notifications</h2><p>Sample updates about your account and purchases.</p><div className="account-notification-row"><span className="account-notification-dot"/><div><strong>Your order CCB-104583 is being processed</strong><p>We’re preparing your items for the next delivery step.</p><small>20 Nov 2026 · Demo notification</small></div></div><div className="account-notification-row"><span className="account-notification-dot"/><div><strong>Welcome to ClickClickBuy</strong><p>Your customer account is ready to explore.</p><small>Today · Demo notification</small></div></div><p className="account-demo-caption">Notification preferences and delivery channels will be configured when the notification service is integrated.</p></section>}
   {section==="support"&&<section className="account-feature-page"><h2>Help & Support</h2><p>Tell us what you need help with. This prototype creates a local sample support request.</p><div className="account-support-options"><Link href="/help"><FileText size={20}/><strong>Help Centre</strong><span>Browse help information</span></Link><Link href="/delivery-information"><Truck size={20}/><strong>Delivery information</strong><span>Understand delivery options</span></Link><Link href="/returns-policy"><RotateCcw size={20}/><strong>Returns policy</strong><span>Review return conditions</span></Link></div><form className="account-form-card" onSubmit={submitTicket}><h3>Submit a support request</h3><label>What do you need help with?<select value={ticketForm.category} onChange={e=>setTicketForm({...ticketForm,category:e.target.value})}>{["Order enquiry","Payment issue","Delivery problem","Damaged or incorrect item","Return or refund","Warranty","Other"].map(x=><option key={x}>{x}</option>)}</select></label><label>Subject<input required value={ticketForm.subject} onChange={e=>setTicketForm({...ticketForm,subject:e.target.value})} placeholder="Briefly describe the issue"/></label><label>Related order (optional)<select value={ticketForm.orderNumber} onChange={e=>setTicketForm({...ticketForm,orderNumber:e.target.value})}><option value="">No specific order</option>{orders.map(o=><option key={o.id}>{o.orderNumber}</option>)}</select></label><label>Message<textarea required rows={4} value={ticketForm.message} onChange={e=>setTicketForm({...ticketForm,message:e.target.value})} placeholder="Tell us how we can help..."/></label><button className="account-primary-button"><MessageSquare size={15}/> Create demo request</button></form><h3 className="account-subheading">Your support requests</h3>{tickets.length?tickets.map(t=><article className="account-ticket-card" key={t.id}><div><strong>{t.id} · {t.subject}</strong><span>{t.category} {t.orderNumber&&`· ${t.orderNumber}`}</span><small>{date(t.createdAt)}</small></div><span className="account-status account-status--processing">{t.status}</span></article>):<p className="account-demo-caption">No support requests have been created in this browser yet.</p>}</section>}
   {section==="settings"&&<section className="account-feature-page"><h2>Account Settings</h2><p>Update the profile details used in this frontend demo.</p><form className="account-form-card" onSubmit={submitProfile}><div className="account-form-grid"><label>First name<input required value={profileForm.firstName} onChange={e=>setProfileForm({...profileForm,firstName:e.target.value})}/></label><label>Last name<input required value={profileForm.lastName} onChange={e=>setProfileForm({...profileForm,lastName:e.target.value})}/></label><label>Email address<input type="email" required value={profileForm.email} onChange={e=>setProfileForm({...profileForm,email:e.target.value})}/></label><label>Phone number<input value={profileForm.phone} onChange={e=>setProfileForm({...profileForm,phone:e.target.value})}/></label></div><button className="account-primary-button">Save profile</button></form><div className="account-policy-callout"><ShieldCheck size={20}/><div><strong>Account security</strong><span>Password changes, multi-factor authentication and session management will be added with the secure account service.</span></div></div></section>}
  </main></div></div>;
}
