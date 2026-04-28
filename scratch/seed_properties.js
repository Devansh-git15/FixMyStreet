const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('fixmystreet.db');

const properties = [
    {
        brokerId: 1,
        title: "Modern 2BHK in Sector 17",
        description: "Fully furnished apartment with modern amenities. Close to market and transit.",
        price: 25000,
        location: "Sector 17",
        city: "Chandigarh",
        bedrooms: 2,
        imageUrl: "https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?auto=format&fit=crop&q=80&w=800",
        status: 'vacant'
    },
    {
        brokerId: 3,
        title: "Luxurious Villa with Garden",
        description: "Spacious 4BHK villa with a private garden and double garage.",
        price: 85000,
        location: "Palm Beach",
        city: "Mumbai",
        bedrooms: 4,
        imageUrl: "https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&q=80&w=800",
        status: 'vacant'
    },
    {
        brokerId: 5,
        title: "Cozy Studio near Metro",
        description: "Perfect for students or young professionals. Walkable distance to metro station.",
        price: 15000,
        location: "Connaught Place",
        city: "Delhi",
        bedrooms: 1,
        imageUrl: "https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?auto=format&fit=crop&q=80&w=800",
        status: 'vacant'
    },
    {
        brokerId: 34,
        title: "High-rise Flat with City View",
        description: "Stunning views of the city skyline. 3BHK with central air conditioning.",
        price: 45000,
        location: "Indiranagar",
        city: "Bangalore",
        bedrooms: 3,
        imageUrl: "https://images.unsplash.com/photo-1493809842364-78817add7ffb?auto=format&fit=crop&q=80&w=800",
        status: 'vacant'
    },
    {
        brokerId: 35,
        title: "Quiet 2BHK near Park",
        description: "Serene environment, perfect for families. Recently renovated.",
        price: 30000,
        location: "Salt Lake",
        city: "Kolkata",
        bedrooms: 2,
        imageUrl: "https://images.unsplash.com/photo-1484154218962-a197022b5858?auto=format&fit=crop&q=80&w=800",
        status: 'vacant'
    }
];

db.serialize(() => {
    // Clear existing properties just in case
    db.run("DELETE FROM properties");
    
    const stmt = db.prepare("INSERT INTO properties (brokerId, title, description, price, location, city, bedrooms, imageUrl, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
    
    properties.forEach(p => {
        stmt.run(p.brokerId, p.title, p.description, p.price, p.location, p.city, p.bedrooms, p.imageUrl, p.status);
    });
    
    stmt.finalize();
    console.log("✅ Seeded 5 properties successfully.");
});

db.close();
