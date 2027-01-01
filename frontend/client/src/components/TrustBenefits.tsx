import { BadgeCheck, PackageCheck, ShieldCheck, Truck } from "lucide-react";
import Link from "next/link";

const benefits = [
  {
    title: "Delivery availability and fees",
    description: "Enter your delivery address at checkout to confirm whether your area is covered and see the applicable fee.",
    linkLabel: "Check delivery options",
    href: "/cart?step=2",
    Icon: Truck,
  },
  {
    title: "Secure Paystack checkout",
    description: "Pay through Paystack. Card details are handled by the payment provider and are not stored by ClickClickBuy.",
    linkLabel: "Continue to checkout",
    href: "/cart?step=2",
    Icon: ShieldCheck,
  },
  {
    title: "Seven-day returns",
    description: "Eligible delivered items have a seven-day return window. Requests are reviewed before approval or refund.",
    linkLabel: null,
    href: null,
    Icon: PackageCheck,
  },
  {
    title: "Shop with confidence",
    description: "Clear product details help you choose what is right for you.",
    linkLabel: "Explore products",
    href: "/products",
    Icon: BadgeCheck,
  },
];

export default function TrustBenefits() {
  return (
    <section className="trust-benefits" aria-label="Shopping with confidence">
      <ul className="trust-benefits__list">
        {benefits.map(({ title, description, linkLabel, href, Icon }) => (
          <li className="trust-benefits__item" key={title}>
            {href ? (
              <Link className="trust-benefits__link" href={href}>
                <span className="trust-benefits__icon" aria-hidden="true">
                  <Icon size={27} strokeWidth={1.8} />
                </span>
                <span className="trust-benefits__copy">
                  <span className="trust-benefits__title">{title}</span>
                  <span className="trust-benefits__description">{description}</span>
                  {linkLabel && (
                    <span className="trust-benefits__action">
                      {linkLabel} <span aria-hidden="true">→</span>
                    </span>
                  )}
                </span>
              </Link>
            ) : (
              <div className="trust-benefits__link">
                <span className="trust-benefits__icon" aria-hidden="true">
                  <Icon size={27} strokeWidth={1.8} />
                </span>
                <span className="trust-benefits__copy">
                  <span className="trust-benefits__title">{title}</span>
                  <span className="trust-benefits__description">{description}</span>
                </span>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
