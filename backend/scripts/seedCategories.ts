import "../config/env";
import mongoose from "mongoose";
import Category from "../models/Category";

type Names = { ar: string; fr: string; en: string };
type SeedCategory = {
  slug: string;
  name: Names;
  children?: { slug: string; name: Names }[];
};

// Starting categories for the mall. The admin can rename, add, hide or
// delete any of them later from the dashboard.
const CATEGORIES: SeedCategory[] = [
  {
    slug: "fashion",
    name: { ar: "الأزياء", fr: "Mode", en: "Fashion" },
    children: [
      {
        slug: "clothing",
        name: { ar: "الملابس", fr: "Vêtements", en: "Clothing" },
      },
      { slug: "shoes", name: { ar: "الأحذية", fr: "Chaussures", en: "Shoes" } },
      {
        slug: "bags-accessories",
        name: {
          ar: "الحقائب والإكسسوارات",
          fr: "Sacs et accessoires",
          en: "Bags & Accessories",
        },
      },
      {
        slug: "watches-jewelry",
        name: {
          ar: "الساعات والمجوهرات",
          fr: "Montres et bijoux",
          en: "Watches & Jewelry",
        },
      },
    ],
  },
  {
    slug: "electronics",
    name: { ar: "الإلكترونيات", fr: "Électronique", en: "Electronics" },
    children: [
      {
        slug: "phones-tablets",
        name: {
          ar: "الهواتف واللوحات الإلكترونية",
          fr: "Téléphones et tablettes",
          en: "Phones & Tablets",
        },
      },
      {
        slug: "computers",
        name: { ar: "الحواسيب", fr: "Informatique", en: "Computers" },
      },
      {
        slug: "tv-audio",
        name: { ar: "التلفاز والصوتيات", fr: "TV et audio", en: "TV & Audio" },
      },
      {
        slug: "electronics-accessories",
        name: {
          ar: "ملحقات إلكترونية",
          fr: "Accessoires électroniques",
          en: "Electronic Accessories",
        },
      },
    ],
  },
  {
    slug: "home-garden",
    name: {
      ar: "المنزل والحديقة",
      fr: "Maison et jardin",
      en: "Home & Garden",
    },
    children: [
      {
        slug: "furniture",
        name: { ar: "الأثاث", fr: "Meubles", en: "Furniture" },
      },
      {
        slug: "kitchen-dining",
        name: {
          ar: "المطبخ وأدوات المائدة",
          fr: "Cuisine et arts de la table",
          en: "Kitchen & Dining",
        },
      },
      {
        slug: "decoration",
        name: { ar: "الديكور", fr: "Décoration", en: "Decoration" },
      },
      {
        slug: "appliances",
        name: {
          ar: "الأجهزة المنزلية",
          fr: "Électroménager",
          en: "Appliances",
        },
      },
    ],
  },
  {
    slug: "beauty-health",
    name: { ar: "الجمال والصحة", fr: "Beauté et santé", en: "Beauty & Health" },
    children: [
      {
        slug: "skincare",
        name: { ar: "العناية بالبشرة", fr: "Soins de la peau", en: "Skincare" },
      },
      {
        slug: "makeup",
        name: { ar: "المكياج", fr: "Maquillage", en: "Makeup" },
      },
      {
        slug: "perfumes",
        name: { ar: "العطور", fr: "Parfums", en: "Perfumes" },
      },
      {
        slug: "hair-care",
        name: {
          ar: "العناية بالشعر",
          fr: "Soins capillaires",
          en: "Hair Care",
        },
      },
    ],
  },
  {
    slug: "food-grocery",
    name: { ar: "المواد الغذائية", fr: "Alimentation", en: "Food & Grocery" },
    children: [
      {
        slug: "groceries",
        name: { ar: "البقالة", fr: "Épicerie", en: "Groceries" },
      },
      {
        slug: "sweets-pastries",
        name: {
          ar: "الحلويات والمعجنات",
          fr: "Pâtisseries et douceurs",
          en: "Sweets & Pastries",
        },
      },
      {
        slug: "beverages",
        name: { ar: "المشروبات", fr: "Boissons", en: "Beverages" },
      },
      {
        slug: "spices-dates",
        name: {
          ar: "التوابل والتمور",
          fr: "Épices et dattes",
          en: "Spices & Dates",
        },
      },
    ],
  },
  {
    slug: "kids-baby",
    name: { ar: "الأطفال والرضع", fr: "Enfants et bébés", en: "Kids & Baby" },
    children: [
      {
        slug: "kids-clothing",
        name: {
          ar: "ملابس الأطفال",
          fr: "Vêtements enfants",
          en: "Kids Clothing",
        },
      },
      { slug: "toys", name: { ar: "الألعاب", fr: "Jouets", en: "Toys" } },
      {
        slug: "baby-care",
        name: { ar: "مستلزمات الرضع", fr: "Puériculture", en: "Baby Care" },
      },
    ],
  },
  {
    slug: "sports-outdoor",
    name: {
      ar: "الرياضة والهواء الطلق",
      fr: "Sport et plein air",
      en: "Sports & Outdoor",
    },
  },
  {
    slug: "books-stationery",
    name: {
      ar: "الكتب والقرطاسية",
      fr: "Livres et papeterie",
      en: "Books & Stationery",
    },
  },
  {
    slug: "automotive",
    name: {
      ar: "السيارات وقطع الغيار",
      fr: "Auto et pièces",
      en: "Automotive",
    },
  },
  {
    slug: "other",
    name: { ar: "أخرى", fr: "Autres", en: "Other" },
  },
];

const run = async () => {
  await mongoose.connect(process.env.MONGO_URI as string);

  let created = 0;

  for (const [index, main] of CATEGORIES.entries()) {
    let mainDoc = await Category.findOne({ slug: main.slug });

    if (!mainDoc) {
      mainDoc = await Category.create({
        name: main.name,
        slug: main.slug,
        order: index,
      });
      created++;
    }

    for (const [childIndex, child] of (main.children ?? []).entries()) {
      if (!(await Category.exists({ slug: child.slug }))) {
        await Category.create({
          name: child.name,
          slug: child.slug,
          parent: mainDoc._id,
          order: childIndex,
        });
        created++;
      }
    }
  }

  console.log(
    `Done: ${created} categories created (existing ones were left untouched).`
  );
  await mongoose.disconnect();
};

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
