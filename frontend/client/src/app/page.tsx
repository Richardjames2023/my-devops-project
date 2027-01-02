import ProductList from "@/components/ProductList";
import HeroSlider from "@/components/HeroSlider";
import ShopByCategory from "@/components/ShopByCategory";
import TrustBenefits from "@/components/TrustBenefits";
import FeaturedFinds from "@/components/FeaturedFinds";
import PromotionBannerPlacement from "@/components/PromotionBannerPlacement";

const Homepage = async ({
  searchParams,
}: {
  searchParams: Promise<{ category: string }>;
}) => {
  const category = (await searchParams).category;
  return (
    <div>
      <PromotionBannerPlacement position="top" />
      <HeroSlider />
      <ShopByCategory />
      <TrustBenefits />
      <ProductList category={category} params="homepage" />
      <FeaturedFinds />
      <PromotionBannerPlacement position="bottom" />
    </div>
  );
};

export default Homepage;
