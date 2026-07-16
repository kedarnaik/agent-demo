"use client";

import { useState } from "react";
import ChatWidget from "@/components/ChatWidget";

const DESTINATIONS = [
  { city: "Lisbon", blurb: "Pastel facades, river light, and pastéis de nata on every corner." },
  { city: "London", blurb: "West End theatre, riverside walks, and centuries of history." },
  { city: "Tokyo", blurb: "Neon streets by night, quiet temples by day." },
];

const FEATURES = [
  { title: "AI trip planning", body: "Ask in plain English — flights, hotels, and weather in one conversation." },
  { title: "Real weather", body: "Live forecasts where available, honest estimates otherwise." },
  { title: "Policy answers", body: "Cancellations, baggage, and loyalty questions answered from our knowledge base." },
];

export default function HomePage() {
  const [chatOpen, setChatOpen] = useState(false);

  return (
    <>
      <header className="site-header">
        <div className="brand">Aviana Travel</div>
      </header>

      <section className="hero">
        <h1>Plan your next trip by just asking.</h1>
        <p>
          Aviana&apos;s AI travel assistant searches flights and hotels, checks the weather, and
          answers policy questions — all in one chat.
        </p>
        <button className="cta-button" onClick={() => setChatOpen(true)}>
          Plan a trip
        </button>
      </section>

      <section className="destinations">
        {DESTINATIONS.map((d) => (
          <div className="destination-card" key={d.city}>
            <h3>{d.city}</h3>
            <p>{d.blurb}</p>
          </div>
        ))}
      </section>

      <section className="features">
        {FEATURES.map((f) => (
          <div className="feature" key={f.title}>
            <h4>{f.title}</h4>
            <p>{f.body}</p>
          </div>
        ))}
      </section>

      <footer className="site-footer">
        Flights and hotels shown are demo (mock) data. Aviana Travel is a portfolio project.
      </footer>

      {!chatOpen && (
        <button className="chat-launcher" onClick={() => setChatOpen(true)}>
          Chat with the travel agent
        </button>
      )}
      <ChatWidget open={chatOpen} onClose={() => setChatOpen(false)} />
    </>
  );
}
