import { BrowserRouter, NavLink, Route, Routes } from "react-router-dom";
import PayWithMpesa from "./pages/PayWithMpesa";
import Transactions from "./pages/Transactions";

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `px-3 py-2 rounded-lg text-sm font-medium ${
    isActive ? "bg-green-600 text-white" : "text-slate-600 hover:bg-green-50"
  }`;

const App = () => (
  <BrowserRouter>
    <div className="min-h-screen bg-gradient-to-br from-green-50 to-white font-sans">
      <header className="bg-white border-b border-slate-200">
        <nav className="max-w-5xl mx-auto flex items-center justify-between p-4">
          <span className="text-lg font-bold text-green-700">M-Pesa Express</span>
          <div className="flex gap-2">
            <NavLink to="/" end className={linkClass}>
              Pay
            </NavLink>
            <NavLink to="/transactions" className={linkClass}>
              Transactions
            </NavLink>
          </div>
        </nav>
      </header>

      <main className="p-4">
        <Routes>
          <Route path="/" element={<PayWithMpesa />} />
          <Route path="/transactions" element={<Transactions />} />
          <Route path="*" element={<p className="text-center text-slate-500 mt-10">Page not found.</p>} />
        </Routes>
      </main>
    </div>
  </BrowserRouter>
);

export default App;
