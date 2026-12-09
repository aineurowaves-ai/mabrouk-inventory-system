import { BrowserRouter, Navigate, Route, Routes, useParams } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { InventoryProvider } from './context/InventoryContext';
import { AppLayout } from './components/AppLayout';
import { LoginPage } from './components/LoginPage';
import { HomeRedirect } from './pages/HomeRedirect';
import { RequestsPage } from './pages/RequestsPage';
import { StockTablePage } from './pages/StockTablePage';
import { CatalogPage } from './pages/CatalogPage';
import { CartPage } from './pages/CartPage';
import { OrdersPage } from './pages/OrdersPage';
import { FromWarehouseOrdersPage } from './pages/FromWarehouseOrdersPage';
import { LogsPage } from './pages/LogsPage';
import { ShoppingPage } from './pages/ShoppingPage';
import { SalesInputPage } from './pages/SalesInputPage';
import { KitchenSalesInputPage } from './pages/KitchenSalesInputPage';
import { StatisticsPage } from './pages/StatisticsPage';
import { RecipesPage } from './pages/RecipesPage';
import { RecipeDetailsPage } from './pages/RecipeDetailsPage';
import { MovementsPage } from './pages/MovementsPage';

function LoginRoute() {
  const { role } = useAuth();
  if (role) return <Navigate to="/" replace />;
  return <LoginPage />;
}

function SalesRoute() {
  const { dept } = useParams<{ dept: string }>();
  if (dept === 'kitchen') return <KitchenSalesInputPage />;
  return <SalesInputPage />;
}

export default function App() {
  return (
    <AuthProvider>
      <InventoryProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginRoute />} />
            <Route element={<AppLayout />}>
              <Route path="/" element={<HomeRedirect />} />
              <Route path="/requests" element={<RequestsPage />} />
              <Route path="/shopping" element={<ShoppingPage />} />
              <Route path="/cart" element={<CartPage />} />
              <Route path="/stock/:dept" element={<StockTablePage />} />
              <Route path="/catalog/:dept" element={<CatalogPage />} />
              <Route path="/logs/:dept" element={<LogsPage />} />
              <Route path="/sales/:dept" element={<SalesRoute />} />
              <Route path="/orders/from-warehouse" element={<FromWarehouseOrdersPage />} />
              <Route
                path="/orders/active-internal"
                element={<Navigate to="/orders/from-warehouse" replace />}
              />
              <Route path="/orders/active-shop" element={<OrdersPage mode="active-shop" />} />
              <Route
                path="/orders/active-warehouse"
                element={<OrdersPage mode="active-warehouse" />}
              />
              <Route path="/orders/history-shop" element={<OrdersPage mode="history-shop" />} />
              <Route path="/orders/courier" element={<OrdersPage mode="courier" />} />
              <Route path="/statistics" element={<StatisticsPage />} />
              <Route path="/recipes" element={<RecipesPage />} />
              <Route path="/recipes/:id" element={<RecipeDetailsPage />} />
              <Route path="/movements" element={<MovementsPage />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </InventoryProvider>
    </AuthProvider>
  );
}
