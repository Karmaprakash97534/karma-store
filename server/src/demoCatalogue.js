const categories = [
  {
    name: "Fashion",
    count: 75,
    types: ["Cotton T-Shirt", "Polo T-Shirt", "Casual Shirt", "Formal Shirt", "Denim Jeans", "Jogger Pants", "Hoodie", "Sweatshirt", "Summer Dress", "Kurta", "Leggings", "Shorts", "Track Pants", "Winter Jacket", "Cardigan"],
    styles: ["Classic", "Everyday", "Premium", "Relaxed", "Modern", "Essential"],
    image: "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=900&q=85",
    minPrice: 299, maxPrice: 2999,
  },
  {
    name: "Electronics",
    count: 65,
    types: ["Smartphone", "Android Mobile Phone", "Laptop", "Business Laptop", "Bluetooth Headphones", "Wireless Earbuds", "Bluetooth Speaker", "Smart Watch", "USB-C Hub", "Wireless Mouse", "Mechanical Keyboard", "Power Bank", "Webcam", "Desk Microphone", "LED Monitor Light", "Phone Stand", "Charging Cable", "Laptop Sleeve"],
    styles: ["Compact", "Everyday", "Pro", "Portable", "Essential"],
    image: "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=900&q=85",
    minPrice: 399, maxPrice: 8999,
  },
  {
    name: "Home & Kitchen",
    count: 65,
    types: ["Ceramic Mug Set", "Stainless Steel Bottle", "Table Lamp", "Cushion Cover Set", "Storage Container Set", "Dinner Plate Set", "Bedsheet Set", "Laundry Basket", "Kitchen Organizer", "Wall Clock", "Desk Organizer", "Frying Pan", "Water Jug", "Bath Towel Set"],
    styles: ["Minimal", "Modern", "Classic", "Space-Saving", "Everyday"],
    image: "https://images.unsplash.com/photo-1507473885765-e6ed057f782c?auto=format&fit=crop&w=900&q=85",
    minPrice: 199, maxPrice: 4999,
  },
  {
    name: "Beauty",
    count: 55,
    types: ["Face Cleanser", "Moisturising Lotion", "Body Wash", "Shampoo", "Conditioner", "Face Moisturiser", "Lip Balm", "Hand Cream", "Hair Serum", "Makeup Brush Set", "Bath Essentials Kit", "Sunscreen Lotion"],
    styles: ["Gentle", "Daily Care", "Hydrating", "Refreshing", "Essential"],
    image: "https://images.unsplash.com/photo-1608248543803-ba4f8c70ae0b?auto=format&fit=crop&w=900&q=85",
    minPrice: 99, maxPrice: 1499,
  },
  {
    name: "Grocery",
    count: 55,
    types: ["Basmati Rice", "Whole Wheat Atta", "Toor Dal", "Moong Dal", "Roasted Almonds", "Cashew Nuts", "Oats", "Poha", "Chana", "Tea Leaves", "Ground Coffee", "Jaggery Powder"],
    styles: ["Daily", "Select", "Family Pack", "Kitchen", "Value"],
    image: "https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=900&q=85",
    minPrice: 49, maxPrice: 999,
  },
  {
    name: "Sports",
    count: 45,
    types: ["Yoga Mat", "Resistance Band Set", "Hand Gripper", "Training Water Bottle", "Skipping Rope", "Gym Gloves", "Fitness Mat", "Cricket Practice Ball", "Football", "Badminton Racket", "Sports Towel", "Workout Duffle Bag"],
    styles: ["Active", "Training", "Pro", "Lightweight", "Performance"],
    image: "https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&w=900&q=85",
    minPrice: 149, maxPrice: 2999,
  },
  {
    name: "Toys & Baby",
    count: 45,
    types: ["Building Blocks Set", "Plush Teddy Bear", "Colouring Activity Set", "Puzzle Board", "Toy Car Set", "Baby Blanket", "Stacking Rings", "Learning Flash Cards", "Soft Ball Set", "Kids Water Bottle", "Drawing Kit", "Story Book Set"],
    styles: ["Creative", "Learning", "Playtime", "Colourful", "Starter"],
    image: "https://images.unsplash.com/photo-1587654780291-39c9404d746b?auto=format&fit=crop&w=900&q=85",
    minPrice: 99, maxPrice: 1999,
  },
  {
    name: "Books",
    count: 35,
    types: ["Ruled Notebook Set", "Daily Planner", "Ballpoint Pen Pack", "Sketch Book", "Journal", "Sticky Notes Set", "Exam Practice Pad", "Hardcover Notebook", "Colour Pencil Set", "Document Folder", "Study Flash Cards", "Desk Calendar"],
    styles: ["Study", "Office", "Creative", "Classic", "Everyday"],
    image: "https://images.unsplash.com/photo-1531346878377-a5be20888e57?auto=format&fit=crop&w=900&q=85",
    minPrice: 39, maxPrice: 799,
  },

  {
    name: "Stationery",
    count: 25,
    types: ["Ballpoint Pen Pack", "Gel Pen Set", "A4 Paper Ream", "Sticky Notes Pack", "Stapler Set", "Whiteboard Marker Set", "File Folder Pack", "Desk Calendar", "Highlighter Set", "Correction Tape Pack"],
    styles: ["Office", "Student", "Premium", "Everyday", "Value"],
    image: "https://images.unsplash.com/photo-1455390582262-044c?auto=format&fit=crop&w=900&q=85",
    minPrice: 39, maxPrice: 1499,
  },
  {
    name: "Cleaning & Housekeeping",
    count: 25,
    types: ["Microfiber Cleaning Cloth Set", "Floor Mop", "Broom Set", "Cleaning Brush Kit", "Garbage Bag Roll", "Spray Bottle Set", "Dishwashing Sponge Pack", "Dustpan Set", "Bucket and Mug Set", "Hand Wash Dispenser"],
    styles: ["Home", "Heavy-Duty", "Compact", "Everyday", "Value"],
    image: "https://images.unsplash.com/photo-1581578731548-c64695cc6952?auto=format&fit=crop&w=900&q=85",
    minPrice: 49, maxPrice: 1999,
  },
  {
    name: "IT & Office",
    count: 10,
    types: ["Office Laptop Stand", "USB-C Docking Station", "Webcam for Meetings", "Office Keyboard and Mouse Combo", "Network Switch", "Printer Paper Pack", "Surge Protector", "Ergonomic Office Chair", "Document Shredder", "Conference Speakerphone"],
    styles: ["Business", "Professional", "Compact", "Workplace", "Essential"],
    image: "https://images.unsplash.com/photo-1498050108023-c5249f4df085?auto=format&fit=crop&w=900&q=85",
    minPrice: 299, maxPrice: 24999,
  },
];

function slugify(value) {
  return value.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function buildDemoProducts() {
  const products = [];
  for (const category of categories) {
    let created = 0;
    for (const style of category.styles) {
      for (const type of category.types) {
        if (created >= category.count) break;
        const name = `${style} ${type}`;
        products.push({
          name,
          slug: `karvio-demo-${slugify(category.name)}-${slugify(name)}`,
          category: category.name,
          brand: "KARVIO Demo",
          description: `Illustrative demo catalogue listing for ${name}. Product details, supplier, final price, image rights and inventory must be verified before commercial sale.`,
          price: category.minPrice + ((created * 137) % (category.maxPrice - category.minPrice + 1)),
          image: category.image,
          sizes: ["One Size"],
          stock: 0,
          active: false,
          approvalStatus: "pending",
          approvalNote: "Demo catalogue item: verify supplier, product details, price and image rights before publishing.",
          wholesaleEnabled: false,
        });
        created += 1;
      }
      if (created >= category.count) break;
    }
    if (created !== category.count) {
      throw new Error(`Category ${category.name} generated ${created}; expected ${category.count}`);
    }
  }
  return products;
}

module.exports = { buildDemoProducts, categories };
