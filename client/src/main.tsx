import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import './index.css';
import { RequireSession, Toaster } from './components/ui';
import { AdminProof, Backoffice, Login } from './pages/Common';
import { Landing } from './pages/landing/Landing';
import { CustomerSettings, MerchantSettings } from './pages/Settings';
import * as C from './pages/customer/CustomerPages';
import * as M from './pages/merchant/MerchantPages';

const cust = (P: (p: { s: any }) => any) => <RequireSession role="customer">{(s) => <P s={s} />}</RequireSession>;
const merch = (P: (p: { s: any }) => any) => <RequireSession role="merchant">{(s) => <P s={s} />}</RequireSession>;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <Toaster />
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/login/:role" element={<Login />} />
          <Route path="/admin" element={<Backoffice />} />
          <Route path="/admin/proof/:txId" element={<AdminProof />} />
          <Route path="/c" element={cust(C.CustomerDashboard)} />
          <Route path="/c/allowance" element={cust(C.AllowancePage)} />
          <Route path="/c/scan" element={cust(C.CustomerScan)} />
          <Route path="/c/confirm" element={cust(C.CustomerConfirm)} />
          <Route path="/c/pay/:txId" element={cust(C.PaymentStatus)} />
          <Route path="/c/proof/:txId" element={cust(C.CustomerProof)} />
          <Route path="/c/history" element={cust(C.CustomerHistory)} />
          <Route path="/c/sync" element={cust(C.CustomerSync)} />
          <Route path="/c/settings" element={cust(CustomerSettings)} />
          <Route path="/m" element={merch(M.MerchantDashboard)} />
          <Route path="/m/receive" element={merch(M.MerchantReceive)} />
          <Route path="/m/scan" element={merch(M.MerchantScan)} />
          <Route path="/m/receipt/:txId" element={merch(M.MerchantReceipt)} />
          <Route path="/m/proof/:txId" element={merch(M.MerchantProof)} />
          <Route path="/m/history" element={merch(M.MerchantHistory)} />
          <Route path="/m/sync" element={merch(M.MerchantSync)} />
          <Route path="/m/settings" element={merch(MerchantSettings)} />
          <Route path="*" element={<Landing />} />
        </Routes>
      </BrowserRouter>
    </MotionConfig>
  </StrictMode>,
);
