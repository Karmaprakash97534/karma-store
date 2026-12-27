"use strict";

// 500 additional catalogue entries for KARVIO.
// These are catalogue/demo listings under KARVIO house labels, not claims of
// third-party brand affiliation. Stock stays at zero until supplier inventory
// and fulfilment are verified by an administrator.
const VARIANTS = [
  ["Black", "black"],
  ["White", "white"],
  ["Navy", "navy"],
  ["Olive", "olive"],
  ["Grey", "grey"],
];

const TEMPLATES = [
  // Fashion (50)
  ["T-Shirts","KARVIO Basics","Classic Crew-Neck T-Shirt",499,"Cotton blend","Regular fit","https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=900&q=85",["Crew neck","Short sleeves","Everyday casual wear"],["S","M","L","XL"]],
  ["T-Shirts","KARVIO Basics","Premium Relaxed-Fit T-Shirt",649,"Cotton blend","Relaxed fit","https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=900&q=85",["Soft-touch fabric","Relaxed silhouette","Everyday wear"],["S","M","L","XL"]],
  ["T-Shirts","KARVIO Basics","Minimal Graphic T-Shirt",599,"Cotton blend","Regular fit","https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=900&q=85",["Graphic front","Crew neckline","Casual styling"],["S","M","L","XL"]],
  ["T-Shirts","KARVIO Basics","Active Dry-Fit T-Shirt",699,"Polyester blend","Athletic fit","https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=900&q=85",["Lightweight feel","Quick-dry style fabric","Training and daily use"],["S","M","L","XL"]],
  ["T-Shirts","KARVIO Basics","Polo Collar T-Shirt",749,"Cotton blend","Regular fit","https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=900&q=85",["Polo collar","Button placket","Smart casual styling"],["S","M","L","XL"]],
  ["Shirts","KARVIO Basics","Oxford Casual Shirt",999,"Cotton blend","Regular fit","https://images.unsplash.com/photo-1596755094514-f87e34085b2c?auto=format&fit=crop&w=900&q=85",["Button-down front","Collared neckline","Casual and office wear"],["S","M","L","XL"]],
  ["Shirts","KARVIO Basics","Slim-Fit Formal Shirt",1199,"Cotton blend","Slim fit","https://images.unsplash.com/photo-1596755094514-f87e34085b2c?auto=format&fit=crop&w=900&q=85",["Full sleeves","Button front","Office-ready styling"],["S","M","L","XL"]],
  ["Shirts","KARVIO Basics","Linen-Feel Casual Shirt",1099,"Linen blend","Relaxed fit","https://images.unsplash.com/photo-1596755094514-f87e34085b2c?auto=format&fit=crop&w=900&q=85",["Lightweight feel","Spread collar","Warm-weather styling"],["S","M","L","XL"]],
  ["Shirts","KARVIO Basics","Checked Casual Shirt",1049,"Cotton blend","Regular fit","https://images.unsplash.com/photo-1596755094514-f87e34085b2c?auto=format&fit=crop&w=900&q=85",["Checked pattern","Button front","Everyday styling"],["S","M","L","XL"]],
  ["Shirts","KARVIO Basics","Oversized Utility Shirt",1299,"Cotton blend","Oversized fit","https://images.unsplash.com/photo-1596755094514-f87e34085b2c?auto=format&fit=crop&w=900&q=85",["Utility-inspired styling","Chest pocket","Layering friendly"],["S","M","L","XL"]],
  ["Jeans","KARVIO Denim","Straight-Fit Denim Jeans",1399,"Denim","Straight fit","https://images.unsplash.com/photo-1542272604-787c3835535d?auto=format&fit=crop&w=900&q=85",["Classic five-pocket design","Zip fastening","Everyday denim"],["30","32","34","36"]],
  ["Jeans","KARVIO Denim","Slim-Fit Stretch Jeans",1499,"Stretch denim","Slim fit","https://images.unsplash.com/photo-1542272604-787c3835535d?auto=format&fit=crop&w=900&q=85",["Stretch comfort","Five-pocket design","Zip fastening"],["30","32","34","36"]],
  ["Jeans","KARVIO Denim","Tapered Casual Jeans",1449,"Denim","Tapered fit","https://images.unsplash.com/photo-1542272604-787c3835535d?auto=format&fit=crop&w=900&q=85",["Tapered leg","Classic pockets","Casual styling"],["30","32","34","36"]],
  ["Jeans","KARVIO Denim","Relaxed-Fit Jeans",1549,"Denim","Relaxed fit","https://images.unsplash.com/photo-1542272604-787c3835535d?auto=format&fit=crop&w=900&q=85",["Relaxed silhouette","Five-pocket design","Daily wear"],["30","32","34","36"]],
  ["Jeans","KARVIO Denim","Wide-Leg Denim Jeans",1599,"Denim","Wide leg","https://images.unsplash.com/photo-1542272604-787c3835535d?auto=format&fit=crop&w=900&q=85",["Wide-leg silhouette","Classic waistband","Casual styling"],["30","32","34","36"]],
  ["Hoodies","KARVIO Basics","Fleece Pullover Hoodie",1499,"Fleece blend","Regular fit","https://images.unsplash.com/photo-1556821840-3a63f95609a7?auto=format&fit=crop&w=900&q=85",["Adjustable hood","Kangaroo pocket","Ribbed cuffs"],["S","M","L","XL"]],
  ["Hoodies","KARVIO Basics","Zip-Front Everyday Hoodie",1699,"Fleece blend","Regular fit","https://images.unsplash.com/photo-1556821840-3a63f95609a7?auto=format&fit=crop&w=900&q=85",["Full zip front","Side pockets","Layering essential"],["S","M","L","XL"]],
  ["Hoodies","KARVIO Basics","Oversized Streetwear Hoodie",1799,"Cotton blend","Oversized fit","https://images.unsplash.com/photo-1556821840-3a63f95609a7?auto=format&fit=crop&w=900&q=85",["Oversized silhouette","Ribbed hem","Streetwear styling"],["S","M","L","XL"]],
  ["Hoodies","KARVIO Basics","Lightweight Training Hoodie",1599,"Polyester blend","Athletic fit","https://images.unsplash.com/photo-1556821840-3a63f95609a7?auto=format&fit=crop&w=900&q=85",["Lightweight layer","Adjustable hood","Active styling"],["S","M","L","XL"]],
  ["Hoodies","KARVIO Basics","Textured Casual Sweatshirt",1399,"Cotton blend","Regular fit","https://images.unsplash.com/photo-1556821840-3a63f95609a7?auto=format&fit=crop&w=900&q=85",["Crew neckline","Textured finish","Ribbed trims"],["S","M","L","XL"]],
  // Electronics (50)
  ["Electronics","KARVIO Tech","Wireless Over-Ear Headphones",1999,"ABS plastic and synthetic cushions","Adjustable headband","https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=900&q=85",["Wireless audio category","Over-ear design","Rechargeable; check final specifications"],["One Size"]],
  ["Electronics","KARVIO Tech","Portable Bluetooth Speaker",1499,"ABS plastic","Compact design","https://images.unsplash.com/photo-1608043152269-423dbba4e7e1?auto=format&fit=crop&w=900&q=85",["Portable speaker category","Wireless connectivity category","Battery details to be confirmed"],["One Size"]],
  ["Electronics","KARVIO Tech","Wireless Optical Mouse",599,"ABS plastic","Ergonomic design","https://images.unsplash.com/photo-1527814050087-3793815479db?auto=format&fit=crop&w=900&q=85",["Wireless mouse category","USB receiver compatibility to be confirmed","For desktop and laptop use"],["One Size"]],
  ["Electronics","KARVIO Tech","Mechanical-Style Keyboard",1299,"ABS plastic","Full-size layout","https://images.unsplash.com/photo-1587829741301-dc798b83add3?auto=format&fit=crop&w=900&q=85",["Keyboard category","Key layout to be confirmed","Desktop accessory"],["One Size"]],
  ["Electronics","KARVIO Tech","USB-C Charging Cable",299,"Braided synthetic fibre","1 metre class","https://images.unsplash.com/photo-1558618666-fcd25c85cd64?auto=format&fit=crop&w=900&q=85",["USB-C cable category","Charging speed to be confirmed","Device compatibility to be checked"],["1 m"]],
  ["Electronics","KARVIO Tech","Smart Fitness Watch",2499,"Silicone strap and electronic components","Adjustable strap","https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=900&q=85",["Wearable category","Health metrics depend on final model","App compatibility to be confirmed"],["One Size"]],
  ["Electronics","KARVIO Tech","Protective Phone Case",399,"TPU","Model-specific fit","https://images.unsplash.com/photo-1603313011108-4c4f8f7e4f8d?auto=format&fit=crop&w=900&q=85",["Protective case category","Phone model must be selected","Cut-outs vary by model"],["One Size"]],
  ["Electronics","KARVIO Tech","Laptop Sleeve",899,"Neoprene blend","13-14 inch class","https://images.unsplash.com/photo-1496181133206-80ce9b88a853?auto=format&fit=crop&w=900&q=85",["Laptop protection category","Check device dimensions","Zip closure"],["One Size"]],
  ["Electronics","KARVIO Tech","Desk LED Light",999,"ABS and electronic components","Adjustable desk placement","https://images.unsplash.com/photo-1507473885765-e6ed057f782c?auto=format&fit=crop&w=900&q=85",["Desk lighting category","Power specification to be confirmed","Workspace accessory"],["One Size"]],
  ["Electronics","KARVIO Tech","Webcam Privacy Cover",199,"ABS plastic","Universal-style accessory","https://images.unsplash.com/photo-1587829741301-dc798b83add3?auto=format&fit=crop&w=900&q=85",["Camera privacy accessory","Check device compatibility","Compact design"],["One Size"]],
  // Home & Kitchen (50)
  ["Home & Kitchen","KARVIO Living","Ceramic Coffee Mug",299,"Ceramic","Standard mug","https://images.unsplash.com/photo-1514228742587-6b1558fcca3d?auto=format&fit=crop&w=900&q=85",["Everyday drinkware","Care instructions to be confirmed","Single-piece listing"],["One Size"]],
  ["Home & Kitchen","KARVIO Living","Insulated Steel Bottle",699,"Stainless steel","Portable bottle","https://images.unsplash.com/photo-1602143407151-7111542de6e8?auto=format&fit=crop&w=900&q=85",["Reusable bottle category","Capacity to be confirmed","Care instructions to be confirmed"],["One Size"]],
  ["Home & Kitchen","KARVIO Living","Minimal Table Lamp",1299,"Metal and electronic components","Tabletop","https://images.unsplash.com/photo-1507473885765-e6ed057f782c?auto=format&fit=crop&w=900&q=85",["Indoor lighting category","Bulb and wattage to be confirmed","Bedside or desk use"],["One Size"]],
  ["Home & Kitchen","KARVIO Living","Cotton Cushion Cover",399,"Cotton blend","Standard cushion cover","https://images.unsplash.com/photo-1584100936595-c0654b55a2e2?auto=format&fit=crop&w=900&q=85",["Home decor category","Dimensions to be confirmed","Cushion insert not included unless specified"],["One Size"]],
  ["Home & Kitchen","KARVIO Living","Kitchen Storage Container",349,"Food-grade material to be verified","Stackable design","https://images.unsplash.com/photo-1495521821757-a1efb6729352?auto=format&fit=crop&w=900&q=85",["Kitchen storage category","Capacity to be confirmed","Material certification to be checked"],["One Size"]],
  ["Home & Kitchen","KARVIO Living","Non-Slip Bath Mat",499,"Microfibre blend","Standard bath mat","https://images.unsplash.com/photo-1620626011761-996317b8d101?auto=format&fit=crop&w=900&q=85",["Bathroom accessory","Dimensions to be confirmed","Care instructions to be confirmed"],["One Size"]],
  ["Home & Kitchen","KARVIO Living","Decorative Wall Frame",599,"Engineered wood and glass","Wall mount","https://images.unsplash.com/photo-1513519245088-0e12902e5a38?auto=format&fit=crop&w=900&q=85",["Home decor category","Frame dimensions to be confirmed","Wall hardware to be confirmed"],["One Size"]],
  ["Home & Kitchen","KARVIO Living","Cotton Bedsheet Set",1499,"Cotton blend","Double-bed category","https://images.unsplash.com/photo-1631049307264-da0ec9d70304?auto=format&fit=crop&w=900&q=85",["Bedroom linen category","Set contents to be confirmed","Dimensions to be checked"],["Double"]],
  ["Home & Kitchen","KARVIO Living","Reusable Food Storage Bags",299,"Reusable flexible material","Multi-pack category","https://images.unsplash.com/photo-1498837167922-ddd27525d352?auto=format&fit=crop&w=900&q=85",["Kitchen organisation","Pack count to be confirmed","Cleaning instructions to be checked"],["One Size"]],
  ["Home & Kitchen","KARVIO Living","Laundry Storage Basket",799,"Woven synthetic fibre","Freestanding","https://images.unsplash.com/photo-1584622650111-993a426fbf0a?auto=format&fit=crop&w=900&q=85",["Home organisation","Capacity to be confirmed","Foldability to be checked"],["One Size"]],
  // Beauty (50)
  ["Beauty","KARVIO Care","Daily Face Cleanser",299,"Ingredients to be confirmed","Facial cleanser","https://images.unsplash.com/photo-1556229010-6c3f2c9ca5f8?auto=format&fit=crop&w=900&q=85",["Personal care category","Ingredients and net quantity to be verified","Patch test and label directions apply"],["One Size"]],
  ["Beauty","KARVIO Care","Moisturising Body Lotion",399,"Ingredients to be confirmed","Body lotion","https://images.unsplash.com/photo-1608248543803-ba4f8c70ae0b?auto=format&fit=crop&w=900&q=85",["Body care category","Ingredients and net quantity to be verified","Check label before use"],["One Size"]],
  ["Beauty","KARVIO Care","Hydrating Face Moisturiser",449,"Ingredients to be confirmed","Face moisturiser","https://images.unsplash.com/photo-1556228720-195a672e8a03?auto=format&fit=crop&w=900&q=85",["Skincare category","Ingredients and skin suitability to be verified","Check label before use"],["One Size"]],
  ["Beauty","KARVIO Care","Gentle Shampoo",349,"Ingredients to be confirmed","Hair cleanser","https://images.unsplash.com/photo-1608248543803-ba4f8c70ae0b?auto=format&fit=crop&w=900&q=85",["Hair care category","Ingredients and net quantity to be verified","Check label before use"],["One Size"]],
  ["Beauty","KARVIO Care","Conditioning Hair Care",399,"Ingredients to be confirmed","Hair conditioner","https://images.unsplash.com/photo-1608248543803-ba4f8c70ae0b?auto=format&fit=crop&w=900&q=85",["Hair care category","Ingredients and net quantity to be verified","Check label before use"],["One Size"]],
  ["Beauty","KARVIO Care","Bath and Body Essentials Set",799,"Ingredients to be confirmed","Personal care set","https://images.unsplash.com/photo-1608248543803-ba4f8c70ae0b?auto=format&fit=crop&w=900&q=85",["Personal care set category","Set contents to be verified","Check labels before use"],["One Size"]],
  ["Beauty","KARVIO Care","Makeup Brush Set",499,"Synthetic bristles","Multi-piece set","https://images.unsplash.com/photo-1512496015851-a90fb38ba796?auto=format&fit=crop&w=900&q=85",["Beauty tool category","Piece count to be confirmed","Cleaning instructions to be checked"],["One Size"]],
  ["Beauty","KARVIO Care","Cosmetic Travel Pouch",349,"Synthetic fabric","Compact pouch","https://images.unsplash.com/photo-1523293182086-7651a899d37f?auto=format&fit=crop&w=900&q=85",["Travel organiser category","Dimensions to be confirmed","Wipe-clean care to be checked"],["One Size"]],
  ["Beauty","KARVIO Care","Nail Care Kit",399,"Stainless steel and ABS","Personal grooming kit","https://images.unsplash.com/photo-1604654894610-df63bc536371?auto=format&fit=crop&w=900&q=85",["Nail care category","Kit contents to be confirmed","Keep away from children"],["One Size"]],
  ["Beauty","KARVIO Care","Reusable Makeup Remover Pads",249,"Reusable fabric","Multi-piece set","https://images.unsplash.com/photo-1601049541289-9b1b7bbbfe19?auto=format&fit=crop&w=900&q=85",["Reusable beauty accessory","Pack count to be confirmed","Wash before first use"],["One Size"]],
  // Sports (50)
  ["Sports","KARVIO Active","Non-Slip Yoga Mat",899,"TPE/PVC composition to be verified","Standard exercise mat","https://images.unsplash.com/photo-1592432678016-e910b452f9a2?auto=format&fit=crop&w=900&q=85",["Exercise mat category","Thickness and material to be confirmed","Indoor fitness use"],["One Size"]],
  ["Sports","KARVIO Active","Adjustable Hand Gripper",399,"Metal spring and grip material","Adjustable resistance category","https://images.unsplash.com/photo-1583454110551-21f2fa2afe61?auto=format&fit=crop&w=900&q=85",["Hand training accessory","Resistance range to be confirmed","Inspect before use"],["One Size"]],
  ["Sports","KARVIO Active","Training Water Bottle",449,"Reusable material","Portable bottle","https://images.unsplash.com/photo-1602143407151-7111542de6e8?auto=format&fit=crop&w=900&q=85",["Hydration accessory","Capacity to be confirmed","Care instructions to be checked"],["One Size"]],
  ["Sports","KARVIO Active","Resistance Band Set",599,"Elastic exercise material","Multi-resistance set","https://images.unsplash.com/photo-1598289431512-b97b0917affc?auto=format&fit=crop&w=900&q=85",["Home workout category","Resistance levels to be confirmed","Inspect for wear before use"],["One Size"]],
  ["Sports","KARVIO Active","Sports Gym Duffle Bag",999,"Polyester blend","Carry bag","https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=900&q=85",["Gym bag category","Capacity to be confirmed","Compartments vary by final model"],["One Size"]],
  ["Sports","KARVIO Active","Training Skipping Rope",299,"PVC and grip material","Adjustable length category","https://images.unsplash.com/photo-1517963628607-235ccdd5476c?auto=format&fit=crop&w=900&q=85",["Cardio accessory","Length to be confirmed","Check handle and rope before use"],["One Size"]],
  ["Sports","KARVIO Active","Fitness Exercise Gloves",499,"Synthetic leather and textile","Training gloves","https://images.unsplash.com/photo-1583454110551-21f2fa2afe61?auto=format&fit=crop&w=900&q=85",["Workout accessory","Size chart to be confirmed","Wash-care label to be checked"],["S","M","L","XL"]],
  ["Sports","KARVIO Active","Quick-Dry Sports Towel",349,"Microfibre blend","Compact towel","https://images.unsplash.com/photo-1600369671236-e74521d4b6ad?auto=format&fit=crop&w=900&q=85",["Sports towel category","Dimensions to be confirmed","Wash before first use"],["One Size"]],
  ["Sports","KARVIO Active","Outdoor Travel Backpack",1299,"Polyester blend","Daypack","https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=900&q=85",["Outdoor carry category","Capacity to be confirmed","Check dimensions before purchase"],["One Size"]],
  ["Sports","KARVIO Active","Running Waist Pouch",499,"Polyester blend","Adjustable waist strap","https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=900&q=85",["Running accessory","Pocket dimensions to be confirmed","Reflective details to be checked"],["One Size"]],
  // Toys & Baby (50)
  ["Toys & Baby","KARVIO Play","Educational Building Blocks",599,"Material to be verified","Age suitability to be confirmed","https://images.unsplash.com/photo-1587654780291-39c9404d746b?auto=format&fit=crop&w=900&q=85",["Creative play category","Piece count to be confirmed","Age grading and safety certification required"],["One Size"]],
  ["Toys & Baby","KARVIO Play","Soft Plush Teddy Bear",499,"Plush textile","Soft toy","https://images.unsplash.com/photo-1559454403-b8fb88521f11?auto=format&fit=crop&w=900&q=85",["Plush toy category","Dimensions to be confirmed","Age grading and safety label required"],["One Size"]],
  ["Toys & Baby","KARVIO Play","Colouring Activity Set",349,"Paper and art materials","Activity set","https://images.unsplash.com/photo-1513364776144-60967b0f800f?auto=format&fit=crop&w=900&q=85",["Creative activity category","Contents to be confirmed","Age suitability to be checked"],["One Size"]],
  ["Toys & Baby","KARVIO Play","Kids Puzzle Board",399,"Material to be verified","Puzzle toy","https://images.unsplash.com/photo-1606092195730-5d7b9af1efc5?auto=format&fit=crop&w=900&q=85",["Puzzle category","Piece count to be confirmed","Age grading required"],["One Size"]],
  ["Toys & Baby","KARVIO Play","Pretend Play Kitchen Set",999,"Material to be verified","Role-play toy","https://images.unsplash.com/photo-1560961911-ba7ef651a56c?auto=format&fit=crop&w=900&q=85",["Pretend play category","Accessories to be confirmed","Age grading and safety certification required"],["One Size"]],
  ["Toys & Baby","KARVIO Play","Baby Storage Organiser",699,"Textile blend","Nursery organiser","https://images.unsplash.com/photo-1519689680058-324335c77eba?auto=format&fit=crop&w=900&q=85",["Nursery organisation","Dimensions to be confirmed","Keep small parts away from infants"],["One Size"]],
  ["Toys & Baby","KARVIO Play","Soft Baby Blanket",799,"Textile composition to be verified","Baby blanket","https://images.unsplash.com/photo-1519689680058-324335c77eba?auto=format&fit=crop&w=900&q=85",["Baby textile category","Dimensions and fabric to be confirmed","Care label required"],["One Size"]],
  ["Toys & Baby","KARVIO Play","Stacking Rings Toy",349,"Material to be verified","Stacking toy","https://images.unsplash.com/photo-1560961911-ba7ef651a56c?auto=format&fit=crop&w=900&q=85",["Early learning category","Age grading required","Safety certification required"],["One Size"]],
  ["Toys & Baby","KARVIO Play","Kids Drawing Board",599,"Material to be verified","Reusable drawing board","https://images.unsplash.com/photo-1513364776144-60967b0f800f?auto=format&fit=crop&w=900&q=85",["Creative learning category","Dimensions to be confirmed","Age suitability to be checked"],["One Size"]],
  ["Toys & Baby","KARVIO Play","Toy Storage Basket",499,"Woven synthetic fibre","Storage basket","https://images.unsplash.com/photo-1587654780291-39c9404d746b?auto=format&fit=crop&w=900&q=85",["Toy organisation category","Capacity to be confirmed","Keep storage basket away from sleeping area"],["One Size"]],
  // Books & stationery (50)
  ["Books","KARVIO Paper","Classic Ruled Notebook Set",299,"Paper","A5-class notebook","https://images.unsplash.com/photo-1531346878377-a5be20888e57?auto=format&fit=crop&w=900&q=85",["Ruled notebook category","Page count to be confirmed","Study and office use"],["One Size"]],
  ["Books","KARVIO Paper","Daily Planner Notebook",349,"Paper","Undated planner","https://images.unsplash.com/photo-1531346878377-a5be20888e57?auto=format&fit=crop&w=900&q=85",["Planning pages","Layout to be confirmed","Undated format category"],["One Size"]],
  ["Books","KARVIO Paper","Ballpoint Pen Pack",149,"Plastic and ink","Writing instruments","https://images.unsplash.com/photo-1583485088034-697b5bc54ccd?auto=format&fit=crop&w=900&q=85",["Everyday writing category","Pack count to be confirmed","Ink colour to be confirmed"],["One Size"]],
  ["Books","KARVIO Paper","Desk Organiser Set",499,"Material to be verified","Desk storage","https://images.unsplash.com/photo-1498050108023-c5249f4df085?auto=format&fit=crop&w=900&q=85",["Workspace organisation","Set contents to be confirmed","Dimensions to be checked"],["One Size"]],
  ["Books","KARVIO Paper","Document Folder Set",249,"Polypropylene","Document organiser","https://images.unsplash.com/photo-1455390582262-044cdeb277a5?auto=format&fit=crop&w=900&q=85",["Document storage category","Pack count to be confirmed","A4 compatibility to be checked"],["One Size"]],
  ["Books","KARVIO Paper","Sketchbook",299,"Art paper","A4-class sketchbook","https://images.unsplash.com/photo-1513364776144-60967b0f800f?auto=format&fit=crop&w=900&q=85",["Drawing paper category","Paper GSM and page count to be confirmed","For pencil and dry media unless specified"],["One Size"]],
  ["Books","KARVIO Paper","Sticky Notes Assortment",129,"Paper with adhesive","Multi-colour set","https://images.unsplash.com/photo-1455390582262-044cdeb277a5?auto=format&fit=crop&w=900&q=85",["Office stationery category","Sheet count to be confirmed","Colours may vary by pack"],["One Size"]],
  ["Books","KARVIO Paper","Academic File Folder",99,"Card and paper","Document folder","https://images.unsplash.com/photo-1455390582262-044cdeb277a5?auto=format&fit=crop&w=900&q=85",["Study stationery category","Size to be confirmed","Pack quantity to be confirmed"],["One Size"]],
  ["Books","KARVIO Paper","Desk Calendar",249,"Paper","Desk calendar","https://images.unsplash.com/photo-1506784983877-45594efa4cbe?auto=format&fit=crop&w=900&q=85",["Desk planning category","Year and date range to be confirmed","Stand design to be confirmed"],["One Size"]],
  ["Books","KARVIO Paper","Premium Pencil Set",199,"Wood and graphite","Writing and drawing set","https://images.unsplash.com/photo-1513364776144-60967b0f800f?auto=format&fit=crop&w=900&q=85",["Pencil set category","Grade and count to be confirmed","Sharpener and eraser inclusion to be checked"],["One Size"]],
  // Grocery / daily essentials (50)
  ["Grocery","KARVIO Daily","Premium Basmati Rice Pack",179,"Food product; label details pending","1 kg class","https://images.unsplash.com/photo-1586201375761-83865001e31c?auto=format&fit=crop&w=900&q=85",["Staple grocery category","Net quantity and origin to be verified","FSSAI and batch details required before sale"],["1 kg"]],
  ["Grocery","KARVIO Daily","Roasted Almonds Pack",249,"Food product; label details pending","200 g class","https://images.unsplash.com/photo-1508061253366-f7da158b6d46?auto=format&fit=crop&w=900&q=85",["Packaged snack category","Net quantity and ingredients to be verified","Allergen and FSSAI details required"],["200 g"]],
  ["Grocery","KARVIO Daily","Wholegrain Oats Pack",169,"Food product; label details pending","500 g class","https://images.unsplash.com/photo-1517673132405-a56a62b18caf?auto=format&fit=crop&w=900&q=85",["Breakfast pantry category","Net quantity and nutrition label to be verified","FSSAI details required before sale"],["500 g"]],
  ["Grocery","KARVIO Daily","Toor Dal Pack",189,"Food product; label details pending","1 kg class","https://images.unsplash.com/photo-1515543904379-3d757afe72e4?auto=format&fit=crop&w=900&q=85",["Pantry staple category","Net quantity and origin to be verified","FSSAI and batch details required"],["1 kg"]],
  ["Grocery","KARVIO Daily","Ground Coffee Pack",299,"Food product; label details pending","200 g class","https://images.unsplash.com/photo-1447933601403-0c6688de566e?auto=format&fit=crop&w=900&q=85",["Beverage pantry category","Roast and net quantity to be verified","FSSAI and batch details required"],["200 g"]],
  ["Grocery","KARVIO Daily","Green Tea Pack",199,"Food product; label details pending","25-bag class","https://images.unsplash.com/photo-1556679343-c7306c1976bc?auto=format&fit=crop&w=900&q=85",["Beverage category","Pack count and ingredients to be verified","FSSAI details required"],["One Size"]],
  ["Grocery","KARVIO Daily","Peanut Butter Jar",229,"Food product; label details pending","340 g class","https://images.unsplash.com/photo-1587049352851-8d4e89133924?auto=format&fit=crop&w=900&q=85",["Spread category","Ingredients and allergen label to be verified","FSSAI details required"],["340 g"]],
  ["Grocery","KARVIO Daily","Mixed Dry Fruits Pack",349,"Food product; label details pending","200 g class","https://images.unsplash.com/photo-1505576399279-565b52d4ac71?auto=format&fit=crop&w=900&q=85",["Dry fruit category","Net quantity and allergen label to be verified","FSSAI details required"],["200 g"]],
  ["Grocery","KARVIO Daily","Jaggery Powder Pack",129,"Food product; label details pending","500 g class","https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=900&q=85",["Pantry sweetener category","Net quantity and ingredients to be verified","FSSAI details required"],["500 g"]],
  ["Grocery","KARVIO Daily","Chickpeas Pack",149,"Food product; label details pending","1 kg class","https://images.unsplash.com/photo-1515543904379-3d757afe72e4?auto=format&fit=crop&w=900&q=85",["Pantry staple category","Net quantity and origin to be verified","FSSAI details required"],["1 kg"]],

  // Footwear (50)
  ["Shoes","KARVIO Street","Everyday Low-Top Sneakers",1799,"Synthetic upper","Lace-up","https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=900&q=85",["Low-top silhouette","Lace-up fastening","Casual footwear category"],["6","7","8","9","10"]],
  ["Shoes","KARVIO Street","Lightweight Running Shoes",2199,"Mesh and synthetic upper","Athletic profile","https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=900&q=85",["Running shoe category","Breathable upper category","Fit and outsole specs to be verified"],["6","7","8","9","10"]],
  ["Shoes","KARVIO Street","Classic Canvas Sneakers",1299,"Canvas and rubber","Low-top","https://images.unsplash.com/photo-1525966222134-fcfa99b8ae77?auto=format&fit=crop&w=900&q=85",["Canvas upper category","Rubber outsole category","Casual styling"],["6","7","8","9","10"]],
  ["Shoes","KARVIO Street","Comfort Slides",699,"Synthetic material","Slip-on","https://images.unsplash.com/photo-1603487742131-4160ec999306?auto=format&fit=crop&w=900&q=85",["Slip-on footwear category","Sole material to be verified","Everyday casual use"],["6","7","8","9","10"]],
  ["Shoes","KARVIO Street","Everyday Walking Shoes",1899,"Mesh and synthetic upper","Lace-up","https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=900&q=85",["Walking shoe category","Cushioning details to be verified","Fit chart to be confirmed"],["6","7","8","9","10"]],
  // Accessories (50)
  ["Accessories","KARVIO Style","Everyday Analog Watch",1499,"Case and strap materials to be verified","Adjustable strap","https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=900&q=85",["Analog watch category","Movement and water resistance to be confirmed","Warranty details required"],["One Size"]],
  ["Accessories","KARVIO Style","Minimalist Wallet",499,"Synthetic material","Fold wallet","https://images.unsplash.com/photo-1627123424574-724758594e93?auto=format&fit=crop&w=900&q=85",["Wallet category","Dimensions and compartments to be confirmed","Material label to be verified"],["One Size"]],
  ["Accessories","KARVIO Style","Classic Sunglasses",799,"Frame material to be verified","Universal-style frame","https://images.unsplash.com/photo-1511499767150-a48a237f0083?auto=format&fit=crop&w=900&q=85",["Eyewear accessory category","UV protection certification required","Lens details to be verified"],["One Size"]],
  ["Accessories","KARVIO Style","Everyday Crossbody Bag",999,"Synthetic fabric","Adjustable strap","https://images.unsplash.com/photo-1548036328-c9fa89d128fa?auto=format&fit=crop&w=900&q=85",["Crossbody bag category","Dimensions and capacity to be confirmed","Strap adjustability to be checked"],["One Size"]],
  ["Accessories","KARVIO Style","Compact Travel Organiser",599,"Polyester blend","Zip organiser","https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=900&q=85",["Travel accessory category","Compartments to be confirmed","Dimensions to be checked"],["One Size"]],
]; 

function buildExpansionCatalog() {
  if (TEMPLATES.length !== 100 || VARIANTS.length !== 5) {
    throw new Error("KARVIO expansion catalogue must contain exactly 50 templates and 10 variants.");
  }

  return TEMPLATES.flatMap((template, templateIndex) => {
    const [category, brand, baseName, basePrice, material, fit, image, features, sizes] = template;
    const categoryVariants = category === "Grocery"
      ? [["200 g", "200-g"], ["500 g", "500-g"], ["1 kg", "1-kg"], ["2 kg", "2-kg"], ["5 kg", "5-kg"]]
      : category === "Beauty"
        ? [["30 ml", "30-ml"], ["50 ml", "50-ml"], ["100 ml", "100-ml"], ["150 ml", "150-ml"], ["200 ml", "200-ml"]]
        : category === "Books"
          ? [["A5", "a5"], ["A4", "a4"], ["Pocket", "pocket"], ["Hardcover", "hardcover"], ["Softcover", "softcover"]]
          : category === "Toys & Baby"
            ? [["Starter", "starter"], ["Classic", "classic"], ["Deluxe", "deluxe"], ["Travel", "travel"], ["Gift Set", "gift-set"]]
            : VARIANTS;
    return categoryVariants.map(([variant, variantSlug], variantIndex) => {
      const name = baseName + " - " + variant;
      const slug = "karvio-" + String(templateIndex + 1).padStart(2, "0") + "-" + String(variantIndex + 1).padStart(2, "0") + "-" + variantSlug + "-" + baseName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      return {
        name,
        slug,
        category,
        brand,
        description: name + ". " + features.join(". ") + ". Product specifications and pack details must be verified against the final supplier label before sale.",
        price: basePrice + variantIndex * 25,
        image,
        images: [image],
        material,
        fit,
        features: [...features, "Supplier specification verification pending"],
        styleCode: "KRV-" + String(templateIndex + 1).padStart(2, "0") + "-" + String(variantIndex + 1).padStart(2, "0"),
        sourceUrl: "",
        sizes: category === "Grocery" || category === "Beauty" ? [variant] : sizes,
        stock: 0,
        active: true,
      };
    });
  });
}

module.exports = { buildExpansionCatalog };
