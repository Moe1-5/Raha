import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { BookingPage } from './portal/BookingPage';
import { OperationsPage } from './portal/OperationsPage';
import "./index.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
  {window.location.pathname.startsWith('/book') ? <BookingPage /> : window.location.pathname.startsWith('/admin') ? <OperationsPage role="admin" /> : window.location.pathname.startsWith('/staff') ? <OperationsPage role="hotel_staff" /> : <App />}
  </React.StrictMode>
);
