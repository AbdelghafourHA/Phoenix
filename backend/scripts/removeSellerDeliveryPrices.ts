import "../config/env";
import mongoose from "mongoose";
import SellerDelivery from "../models/SellerDelivery";

// Run ONCE, from the backend folder:
//   npx ts-node-dev --transpile-only scripts/removeSellerDeliveryPrices.ts
//
// Delivery prices now belong to the super admin only. This deletes the
// "homePrice" that sellers had saved on a wilaya or on a commune, so that no
// old price stays hidden in the database. Their on/off choices are kept.
// Running it twice is safe. Orders already placed are not touched.

const run = async () => {
  await mongoose.connect(process.env.MONGO_URI as string);

  // Raw collection access: the model no longer has a homePrice field, so
  // Mongoose would silently drop this update. The pipeline rebuilds every rule
  // with only the fields that stay (it works even if a rule has no communes).
  const result = await SellerDelivery.collection.updateMany({}, [
    {
      $set: {
        coverage: {
          $map: {
            input: { $ifNull: ["$coverage", []] },
            as: "wilaya",
            in: {
              wilayaCode: "$$wilaya.wilayaCode",
              enabled: { $ifNull: ["$$wilaya.enabled", null] },
              communes: {
                $map: {
                  input: { $ifNull: ["$$wilaya.communes", []] },
                  as: "commune",
                  in: {
                    communeId: "$$commune.communeId",
                    enabled: "$$commune.enabled",
                  },
                },
              },
            },
          },
        },
      },
    },
  ]);

  console.log(
    `Done: ${result.matchedCount} seller delivery settings checked, ${result.modifiedCount} cleaned.`
  );
  await mongoose.disconnect();
};

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
