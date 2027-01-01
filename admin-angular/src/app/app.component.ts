import { CommonModule } from '@angular/common';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';


interface DashboardSummary {
  generatedAt: string;
  metrics: {
    activeProducts: number; totalProducts: number; activeSellers: number;
    pendingSellerApplications: number; pendingOrders: number; totalOrders: number;
    lowStockProducts: number; pendingReturns: number; pendingQuotes: number;
    gmv: number; last30DaysGmv: number;
  };
  recentOrders: { _id: string; total: number; status: string; paymentMethod: string; createdAt: string }[];
}

interface SellerApplication {
  _id: string;
  businessName: string;
  ownerName: string;
  email: string;
  phone: string;
  gstin?: string;
  businessAddress: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
}
interface AdminOrder { _id: string; customer?: { name?: string; phone?: string; city?: string; state?: string; pincode?: string }; items?: { name: string; quantity: number; price: number }[]; subtotal: number; shippingFee: number; total: number; paymentMethod: string; status: string; createdAt: string; }
interface AdminProduct { _id: string; name: string; category: string; description?: string; price: number; stock: number; image?: string; sizes?: string[]; active: boolean; sellerId?: string | null; createdAt?: string; }
interface SellerProduct {
  _id: string; name: string; category: string; description?: string;
  price: number; stock: number; image?: string; sizes?: string[]; active: boolean;
}
interface ProductForm {
  name: string; category: string; description: string; price: number;
  stock: number; image: string; sizes: string;
}
const emptyProduct = (): ProductForm => ({
  name: '', category: 'Fashion', description: '', price: 0, stock: 0, image: '', sizes: 'One Size'
});

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="shell">
      <aside class="sidebar">
        <div class="brand"><span class="brand-mark">K</span><div><strong>KARVIO</strong><small>CONTROL CENTER</small></div></div>
        <p class="nav-label">WORKSPACE</p>
        <button class="nav" [class.active]="view === 'dashboard'" (click)="view = 'dashboard'; loadDashboard()">▦ &nbsp; Overview</button>
        <button class="nav" [class.active]="view === 'admin'" (click)="view = 'admin'">▦ &nbsp; Admin review</button>
        <button class="nav" [class.active]="view === 'catalog'" (click)="view = 'catalog'; loadAdminProducts()">▤ &nbsp; Product moderation</button>
        <button class="nav" [class.active]="view === 'orders'" (click)="view = 'orders'; loadOrders()">▧ &nbsp; Orders</button>
        <button class="nav" [class.active]="view === 'seller'" (click)="view = 'seller'">▣ &nbsp; Seller workspace</button>
        <div class="sidebar-foot">Marketplace administration<br><span>React storefront · Angular admin & seller</span></div>
      </aside>
      <main class="main">
        <header class="topbar"><div><span class="eyebrow">KARVIO / {{ view === 'dashboard' ? 'OVERVIEW' : view === 'admin' ? 'ADMIN' : view === 'catalog' ? 'CATALOG' : view === 'orders' ? 'ORDERS' : 'SELLER' }}</span><h1>{{ view === 'dashboard' ? 'Marketplace overview' : view === 'admin' ? 'Seller applications' : view === 'catalog' ? 'Product moderation' : view === 'orders' ? 'Order management' : 'Seller workspace' }}</h1></div><div class="topbar-actions"><span class="secure">● API connected when configured</span><button *ngIf="adminToken" class="sign-out" type="button" (click)="adminLogout()">Sign out</button></div></header>

        <ng-container *ngIf="view === 'dashboard'">
          <section class="intro"><div><h2>Live marketplace health</h2><p>Metrics are loaded from the protected KARVIO API. No demo figures are shown.</p></div><span class="count" *ngIf="dashboardSummary">Updated {{ dashboardSummary.generatedAt | date:'short' }}</span></section>
          <section class="auth-panel"><div><strong>Admin authorization</strong><p>Sign in to load real marketplace metrics.</p></div><div class="auth-controls"><input *ngIf="!adminToken" type="password" [(ngModel)]="adminPassword" placeholder="Admin password" (keyup.enter)="loadDashboard()"><button (click)="loadDashboard()" [disabled]="dashboardLoading">{{ dashboardLoading ? 'Loading…' : (adminToken ? 'Refresh overview' : 'Sign in & load') }}</button></div></section>
          <p class="message error" *ngIf="dashboardError">{{ dashboardError }}</p>
          <ng-container *ngIf="dashboardSummary as summary">
            <section class="dashboard-grid">
              <article class="metric-card"><span>GMV · all active orders</span><strong>₹{{ summary.metrics.gmv | number:'1.0-0' }}</strong><small>Not platform revenue or profit</small></article>
              <article class="metric-card"><span>GMV · last 30 days</span><strong>₹{{ summary.metrics.last30DaysGmv | number:'1.0-0' }}</strong><small>Rolling 30-day period</small></article>
              <article class="metric-card"><span>Active products</span><strong>{{ summary.metrics.activeProducts | number }}</strong><small>{{ summary.metrics.totalProducts }} total listings</small></article>
              <article class="metric-card"><span>Active sellers</span><strong>{{ summary.metrics.activeSellers | number }}</strong><small>{{ summary.metrics.pendingSellerApplications }} applications pending</small></article>
              <article class="metric-card"><span>Orders awaiting fulfilment</span><strong>{{ summary.metrics.pendingOrders | number }}</strong><small>{{ summary.metrics.totalOrders }} non-cancelled orders</small></article>
              <article class="metric-card"><span>Low-stock products</span><strong>{{ summary.metrics.lowStockProducts | number }}</strong><small>Active products with stock ≤ 5</small></article>
              <article class="metric-card"><span>Return requests</span><strong>{{ summary.metrics.pendingReturns | number }}</strong><small>Awaiting review</small></article>
              <article class="metric-card"><span>Wholesale quotes</span><strong>{{ summary.metrics.pendingQuotes | number }}</strong><small>Awaiting response</small></article>
            </section>
            <section class="table-card"><div class="table-head"><div><h3>Recent orders</h3><p>Latest five non-cancelled orders.</p></div><span class="pill">LIVE API</span></div>
              <div class="empty" *ngIf="!summary.recentOrders.length">No orders recorded yet.</div>
              <div class="table-wrap" *ngIf="summary.recentOrders.length"><table><thead><tr><th>ORDER</th><th>DATE</th><th>VALUE</th><th>PAYMENT</th><th>STATUS</th></tr></thead><tbody>
                <tr *ngFor="let order of summary.recentOrders"><td>#{{ order._id.slice(-8).toUpperCase() }}</td><td>{{ order.createdAt | date:'medium' }}</td><td>₹{{ order.total | number:'1.0-2' }}</td><td>{{ order.paymentMethod }}</td><td>{{ order.status }}</td></tr>
              </tbody></table></div>
            </section>
          </ng-container>
          <div class="empty" *ngIf="!dashboardSummary && !dashboardLoading && !dashboardError">Sign in to view dashboard metrics.</div>
        </ng-container>

        <ng-container *ngIf="view === 'admin'">
          <section class="intro"><div><h2>Seller review queue</h2><p>Review marketplace partner applications before granting seller access.</p></div><span class="count">{{ applications.length }} records</span></section>
          <section class="auth-panel">
            <div><strong>Admin authorization</strong><p>Enter the admin password to load private seller applications.</p></div>
            <div class="auth-controls"><input *ngIf="!adminToken" type="password" [(ngModel)]="adminPassword" placeholder="Admin password" (keyup.enter)="loadApplications()"><button (click)="loadApplications()" [disabled]="loading">{{ loading ? 'Loading…' : (adminToken ? 'Refresh applications' : 'Sign in & load') }}</button></div>
          </section>
          <p class="message error" *ngIf="error">{{ error }}</p><p class="message success" *ngIf="notice">{{ notice }}</p>
          <section class="table-card">
            <div class="table-head"><div><h3>Applications</h3><p>Newest submissions appear first.</p></div><span class="pill">LIVE API</span></div>
            <div class="empty" *ngIf="!applications.length">No applications loaded. Authorize above to view the review queue.</div>
            <div class="table-wrap" *ngIf="applications.length"><table><thead><tr><th>BUSINESS</th><th>OWNER</th><th>CONTACT</th><th>STATUS</th><th>SUBMITTED</th><th>REVIEW</th></tr></thead>
              <tbody><tr *ngFor="let item of applications"><td><strong>{{ item.businessName }}</strong><small>{{ item.businessAddress }}</small></td><td>{{ item.ownerName }}<small>{{ item.gstin || 'GSTIN not supplied' }}</small></td><td>{{ item.email }}<small>{{ item.phone }}</small></td><td><span class="status" [class.pending]="item.status === 'pending'" [class.approved]="item.status === 'approved'" [class.rejected]="item.status === 'rejected'">{{ item.status }}</span></td><td>{{ item.createdAt | date:'mediumDate' }}</td><td><div class="actions" *ngIf="item.status === 'pending'"><button class="approve" (click)="review(item, 'approved')">Approve</button><button class="reject" (click)="review(item, 'rejected')">Reject</button></div><span *ngIf="item.status !== 'pending'">Reviewed</span></td></tr></tbody>
            </table></div>
          </section>
        </ng-container>


        <ng-container *ngIf="view === 'catalog'">
          <section class="intro"><div><h2>Marketplace catalogue</h2><p>Review seller-submitted listings and publish only products that meet marketplace standards.</p></div><span class="count">{{ adminProducts.length }} products</span></section>
          <section class="auth-panel"><div><strong>Admin authorization</strong><p>Use the same admin password configured on the backend.</p></div><div class="auth-controls"><input *ngIf="!adminToken" type="password" [(ngModel)]="adminPassword" placeholder="Admin password" (keyup.enter)="loadAdminProducts()"><button (click)="loadAdminProducts()" [disabled]="productLoading">{{ productLoading ? 'Loading…' : (adminToken ? 'Refresh catalogue' : 'Sign in & load') }}</button></div></section>
          <p class="message error" *ngIf="catalogError">{{ catalogError }}</p><p class="message success" *ngIf="catalogNotice">{{ catalogNotice }}</p>
          <section class="table-card"><div class="table-head"><div><h3>All marketplace products</h3><p>Inactive seller listings remain hidden from customers until published.</p></div><span class="pill">ADMIN REVIEW</span></div>
            <div class="empty" *ngIf="!adminProducts.length">No catalogue loaded. Authorize above to view products.</div>
            <div class="table-wrap" *ngIf="adminProducts.length"><table><thead><tr><th>PRODUCT</th><th>PRICE</th><th>STOCK</th><th>OWNER</th><th>STATUS</th><th>ACTION</th></tr></thead><tbody>
              <tr *ngFor="let p of adminProducts"><td><strong>{{ p.name }}</strong><small>{{ p.category }}</small></td><td>₹{{ p.price }}</td><td>{{ p.stock }}</td><td>{{ p.sellerId ? 'Marketplace seller' : 'KARVIO admin' }}</td><td><span class="status" [class.approved]="p.active" [class.pending]="!p.active">{{ p.active ? 'Published' : 'Pending / hidden' }}</span></td><td><button *ngIf="!p.active" class="approve" (click)="setProductVisibility(p, true)" [disabled]="productLoading">Publish</button><button *ngIf="p.active" class="reject" (click)="setProductVisibility(p, false)" [disabled]="productLoading">Unpublish</button></td></tr>
            </tbody></table></div>
          </section>
        </ng-container>


        <ng-container *ngIf="view === 'orders'">
          <section class="intro"><div><h2>Order management</h2><p>Review customer orders and update fulfilment status.</p></div><span class="count">{{ adminOrders.length }} orders</span></section>
          <section class="auth-panel"><div><strong>Admin authorization</strong><p>Enter the backend admin password to load customer orders.</p></div><div class="auth-controls"><input *ngIf="!adminToken" type="password" [(ngModel)]="adminPassword" placeholder="Admin password" (keyup.enter)="loadOrders()"><button (click)="loadOrders()" [disabled]="ordersLoading">{{ ordersLoading ? 'Loading…' : (adminToken ? 'Refresh orders' : 'Sign in & load') }}</button></div></section>
          <p class="message error" *ngIf="ordersError">{{ ordersError }}</p><p class="message success" *ngIf="ordersNotice">{{ ordersNotice }}</p>
          <section class="table-card"><div class="table-head"><div><h3>Recent orders</h3><p>Latest 100 orders from the marketplace.</p></div><span class="pill">COD ORDERS</span></div>
            <div class="empty" *ngIf="!adminOrders.length">No orders loaded. Authorize above to view orders.</div>
            <div class="table-wrap" *ngIf="adminOrders.length"><table><thead><tr><th>ORDER</th><th>CUSTOMER</th><th>ITEMS</th><th>TOTAL</th><th>PAYMENT</th><th>STATUS</th><th>UPDATE</th></tr></thead><tbody>
              <tr *ngFor="let o of adminOrders"><td><strong>#{{ o._id.slice(-8).toUpperCase() }}</strong><small>{{ o.createdAt | date:'medium' }}</small></td><td>{{ o.customer?.name }}<small>{{ o.customer?.phone }} · {{ o.customer?.city }}</small></td><td>{{ o.items?.length || 0 }} lines</td><td>₹{{ o.total }}</td><td>{{ o.paymentMethod }}</td><td><span class="status" [class.approved]="o.status === 'Delivered'" [class.pending]="o.status === 'Pending'">{{ o.status }}</span></td><td><select #status [value]="o.status"><option>Pending</option><option>Confirmed</option><option>Shipped</option><option>Delivered</option><option>Cancelled</option></select><button (click)="updateOrderStatus(o, status.value)" [disabled]="ordersLoading">Save</button></td></tr>
            </tbody></table></div>
          </section>
        </ng-container>

        <ng-container *ngIf="view === 'seller'">
          <section class="intro"><div><h2>Manage your catalogue</h2><p>Sign in with the seller account activated by KARVIO.</p></div><span class="count" *ngIf="seller">{{ seller.businessName }}</span></section>
          <section class="auth-panel" *ngIf="!seller">
            <div><strong>Seller sign in</strong><p>Use the email and password you set after account activation.</p></div>
            <div class="auth-controls"><input type="email" [(ngModel)]="sellerEmail" placeholder="Seller email"><input type="password" [(ngModel)]="sellerPassword" placeholder="Password" (keyup.enter)="sellerLogin()"><button (click)="sellerLogin()" [disabled]="sellerLoading">{{ sellerLoading ? 'Signing in…' : 'Sign in' }}</button></div>
          </section>
          <ng-container *ngIf="seller">
            <section class="auth-panel"><div><strong>Welcome, {{ seller.ownerName }}</strong><p>{{ seller.email }} · Your listings are scoped to your seller account.</p></div><button class="reject" (click)="sellerLogout()">Sign out</button></section>
            <section class="table-card product-form">
              <div class="table-head"><div><h3>{{ editingId ? 'Edit product' : 'Add a product' }}</h3><p>New or updated listings require admin review before publication.</p></div><span class="pill">SELLER INVENTORY</span></div>
              <div class="form-grid">
                <label>Product name<input [(ngModel)]="productForm.name" placeholder="e.g. Classic cotton shirt"></label>
                <label>Category<select [(ngModel)]="productForm.category"><option>Fashion</option><option>Electronics</option><option>Home & Kitchen</option><option>Beauty</option><option>Sports</option><option>Toys & Baby</option><option>Books</option><option>Grocery</option></select></label>
                <label>Price (₹)<input type="number" min="0" [(ngModel)]="productForm.price"></label>
                <label>Stock quantity<input type="number" min="0" step="1" [(ngModel)]="productForm.stock"></label>
                <label class="wide">Upload product image (JPEG, PNG, WebP or AVIF · max 5 MB)
                  <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" (change)="uploadProductImage($event)" [disabled]="imageUploading || sellerLoading">
                  <small *ngIf="imageUploading">Uploading securely to product storage…</small>
                  <small *ngIf="productForm.image">Image ready: {{ productForm.image }}</small>
                </label>
                <label class="wide">Image URL (optional manual URL)<input [(ngModel)]="productForm.image" placeholder="https://..."></label>
                <label class="wide">Description<textarea [(ngModel)]="productForm.description" rows="3" placeholder="Product details"></textarea></label>
                <label class="wide">Sizes (comma separated)<input [(ngModel)]="productForm.sizes" placeholder="S, M, L, XL"></label>
              </div>
              <div class="form-actions"><button (click)="saveProduct()" [disabled]="sellerLoading">{{ editingId ? 'Save changes' : 'Submit for review' }}</button><button class="reject" *ngIf="editingId" (click)="cancelEdit()">Cancel</button></div>
            </section>
            <section class="table-card">
              <div class="table-head"><div><h3>Your products</h3><p>{{ products.length }} listings · publication is controlled by admin</p></div><button (click)="loadProducts()">Refresh</button></div>
              <div class="empty" *ngIf="!products.length">No products yet. Add your first product above.</div>
              <div class="table-wrap" *ngIf="products.length"><table><thead><tr><th>PRODUCT</th><th>PRICE</th><th>STOCK</th><th>VISIBILITY</th><th>ACTIONS</th></tr></thead><tbody>
                <tr *ngFor="let p of products"><td><strong>{{ p.name }}</strong><small>{{ p.category }}</small></td><td>₹{{ p.price }}</td><td>{{ p.stock }}</td><td><span class="status" [class.approved]="p.active" [class.pending]="!p.active">{{ p.active ? 'Published' : 'Hidden / review' }}</span></td><td><div class="actions"><button (click)="editProduct(p)">Edit</button><button class="reject" (click)="archiveProduct(p)" [disabled]="!p.active">Hide</button></div></td></tr>
              </tbody></table></div>
            </section>
          </ng-container>
        </ng-container>
        <p class="message error" *ngIf="sellerError">{{ sellerError }}</p><p class="message success" *ngIf="sellerNotice">{{ sellerNotice }}</p>
        <footer>© {{ year }} KARVIO · Marketplace workspace</footer>
      </main>
    </div>
  `
})
export class AppComponent {
  private readonly http = inject(HttpClient);
  readonly year = new Date().getFullYear();
  readonly apiBase = (globalThis as typeof globalThis & { KARVIO_API_URL?: string }).KARVIO_API_URL || 'http://localhost:5000/api/v1';
  view: 'dashboard' | 'admin' | 'catalog' | 'orders' | 'seller' = 'dashboard';
  adminPassword = '';
  adminToken = '';
  applications: SellerApplication[] = [];
  loading = false;
  error = '';
  notice = '';
  sellerEmail = '';
  sellerPassword = '';
  sellerToken = '';
  seller: { businessName: string; ownerName: string; email: string } | null = null;
  sellerLoading = false;
  imageUploading = false;
  sellerError = '';
  sellerNotice = '';
  products: SellerProduct[] = [];
  adminProducts: AdminProduct[] = [];
  adminOrders: AdminOrder[] = [];
  dashboardSummary: DashboardSummary | null = null;
  dashboardLoading = false;
  dashboardError = '';
  ordersLoading = false;
  ordersError = '';
  ordersNotice = '';
  productLoading = false;
  catalogError = '';
  catalogNotice = '';
  productForm: ProductForm = emptyProduct();
  editingId = '';



  clearAdminSession(): void {
    this.adminToken = '';
    this.adminPassword = '';
    this.dashboardSummary = null;
    this.applications = [];
    this.adminProducts = [];
    this.adminOrders = [];
    this.dashboardError = '';
    this.error = '';
    this.notice = '';
    this.catalogError = '';
    this.catalogNotice = '';
    this.ordersError = '';
    this.ordersNotice = '';
    this.dashboardLoading = false;
    this.loading = false;
    this.productLoading = false;
    this.ordersLoading = false;
  }

  adminLogout(): void {
    this.clearAdminSession();
    this.dashboardError = 'You have been signed out.';
  }

  adminHeaders(): HttpHeaders { return new HttpHeaders({ Authorization: 'Bearer ' + this.adminToken }); }
  loginAdmin(onSuccess: () => void, onError: (message: string) => void): void {
    if (!this.adminPassword.trim()) { onError('Enter the admin password first.'); return; }
    this.http.post<{ accessToken: string }>(this.apiBase + '/admin/login', { password: this.adminPassword }).subscribe({
      next: (response) => { this.adminToken = response.accessToken; this.adminPassword = ''; onSuccess(); },
      error: (e: { error?: { message?: string } }) => onError(e.error?.message || 'Admin sign in failed.')
    });
  }

  loadDashboard(): void {
    if (!this.adminToken) {
      this.loginAdmin(() => this.loadDashboard(), (message) => { this.dashboardError = message; });
      return;
    }
    this.dashboardLoading = true;
    this.dashboardError = '';
    this.http.get<DashboardSummary & { success: boolean }>(this.apiBase + '/admin/dashboard/summary', { headers: this.adminHeaders() }).subscribe({
      next: (response) => { this.dashboardSummary = response; this.dashboardLoading = false; },
      error: (e: { status?: number; error?: { message?: string } }) => {
        if (e.status === 401) this.clearAdminSession();
        this.dashboardLoading = false;
        this.dashboardError = e.error?.message || 'Could not load live dashboard metrics.';
      }
    });
  }

  loadOrders(): void {
    if (!this.adminToken) { this.loginAdmin(() => this.loadOrders(), (message) => { this.ordersError = message; }); return; }
    this.ordersLoading = true; this.ordersError = ''; this.ordersNotice = '';
    const headers = this.adminHeaders();
    this.http.get<{ orders: AdminOrder[] }>(this.apiBase + '/orders', { headers }).subscribe({
      next: (r) => { this.adminOrders = r.orders || []; this.ordersLoading = false; },
      error: (e: { status?: number; error?: { message?: string } }) => { if (e.status === 401) this.clearAdminSession(); this.ordersLoading = false; this.ordersError = e.error?.message || 'Could not load orders.'; }
    });
  }
  updateOrderStatus(order: AdminOrder, status: string): void {
    const headers = this.adminHeaders();
    this.ordersLoading = true; this.ordersError = ''; this.ordersNotice = '';
    this.http.patch(this.apiBase + '/orders/' + order._id + '/status', { status }, { headers }).subscribe({
      next: () => { order.status = status; this.ordersLoading = false; this.ordersNotice = 'Order ' + order._id.slice(-8).toUpperCase() + ' updated to ' + status + '.'; },
      error: (e: { status?: number; error?: { message?: string } }) => { if (e.status === 401) this.clearAdminSession(); this.ordersLoading = false; this.ordersError = e.error?.message || 'Could not update order status.'; }
    });
  }
  loadAdminProducts(): void {
    if (!this.adminToken) { this.loginAdmin(() => this.loadAdminProducts(), (message) => { this.catalogError = message; }); return; }
    this.productLoading = true; this.catalogError = ''; this.catalogNotice = '';
    const headers = this.adminHeaders();
    this.http.get<{ products: AdminProduct[] }>(this.apiBase + '/products/admin', { headers }).subscribe({
      next: (r) => { this.adminProducts = r.products || []; this.productLoading = false; },
      error: (e: { status?: number; error?: { message?: string } }) => { if (e.status === 401) this.clearAdminSession(); this.productLoading = false; this.catalogError = e.error?.message || 'Could not load catalogue.'; }
    });
  }
  setProductVisibility(p: AdminProduct, active: boolean): void {
    const headers = this.adminHeaders();
    this.productLoading = true; this.catalogError = ''; this.catalogNotice = '';
    const payload = { name: p.name, category: p.category, description: p.description || '', price: p.price, stock: p.stock, image: p.image || '', sizes: p.sizes || ['One Size'], active };
    this.http.patch(this.apiBase + '/products/' + p._id, payload, { headers }).subscribe({
      next: () => { this.productLoading = false; this.catalogNotice = p.name + (active ? ' is now published.' : ' has been hidden.'); this.loadAdminProducts(); },
      error: (e: { status?: number; error?: { message?: string } }) => { if (e.status === 401) this.clearAdminSession(); this.productLoading = false; this.catalogError = e.error?.message || 'Could not update product visibility.'; }
    });
  }
  loadApplications(): void {
    if (!this.adminToken) { this.loginAdmin(() => this.loadApplications(), (message) => { this.error = message; }); return; }
    this.loading = true; this.error = ''; this.notice = '';
    const headers = this.adminHeaders();
    this.http.get<{ applications: SellerApplication[] }>(this.apiBase + '/sellers/applications', { headers }).subscribe({
      next: (response) => { this.applications = response.applications || []; this.loading = false; },
      error: (err: { status?: number; error?: { message?: string } }) => { if (err.status === 401) this.clearAdminSession(); this.loading = false; this.error = err.error?.message || 'Unable to load applications. Check API URL and admin password.'; }
    });
  }
  review(item: SellerApplication, status: 'approved' | 'rejected'): void {
    const headers = this.adminHeaders();
    this.http.patch<{ activationToken?: string }>(this.apiBase + '/sellers/applications/' + item._id + '/status', { status }, { headers }).subscribe({
      next: (response) => {
        item.status = status;
        this.notice = status === 'approved'
          ? item.businessName + ' approved. Activation token: ' + (response.activationToken || 'No token returned (account may already be active).') + ' — share privately with the seller.'
          : item.businessName + ' was rejected.';
        this.error = '';
      },
      error: (err: { status?: number; error?: { message?: string } }) => { if (err.status === 401) this.clearAdminSession(); this.error = err.error?.message || 'Could not update this application.'; }
    });
  }
  sellerLogin(): void {
    this.sellerError = ''; this.sellerNotice = '';
    if (!this.sellerEmail.trim() || !this.sellerPassword) { this.sellerError = 'Enter your seller email and password.'; return; }
    this.sellerLoading = true;
    this.http.post<{ accessToken: string; seller: { businessName: string; ownerName: string; email: string } }>(this.apiBase + '/sellers/login', { email: this.sellerEmail, password: this.sellerPassword }).subscribe({
      next: (r) => { this.sellerToken = r.accessToken; this.seller = r.seller; this.sellerPassword = ''; this.sellerLoading = false; this.loadProducts(); },
      error: (e: { error?: { message?: string } }) => { this.sellerLoading = false; this.sellerError = e.error?.message || 'Seller sign in failed.'; }
    });
  }
  sellerHeaders(): HttpHeaders { return new HttpHeaders({ Authorization: 'Bearer ' + this.sellerToken }); }
  uploadProductImage(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];
    if (!allowedTypes.includes(file.type)) {
      this.sellerError = 'Choose a JPEG, PNG, WebP or AVIF image.';
      input.value = '';
      return;
    }
    if (file.size < 1 || file.size > 5 * 1024 * 1024) {
      this.sellerError = 'Product images must be between 1 byte and 5 MB.';
      input.value = '';
      return;
    }
    if (!this.sellerToken) {
      this.sellerError = 'Sign in as a seller before uploading product images.';
      input.value = '';
      return;
    }

    this.imageUploading = true;
    this.sellerError = '';
    this.sellerNotice = '';
    this.http.post<{
      uploadUrl: string;
      fields: Record<string, string>;
      imageUrl: string;
    }>(this.apiBase + '/sellers/me/image-upload-url', {
      contentType: file.type,
      fileName: file.name,
      sizeBytes: file.size,
    }, { headers: this.sellerHeaders() }).subscribe({
      next: (upload) => {
        const form = new FormData();
        Object.entries(upload.fields).forEach(([key, value]) => form.append(key, value));
        form.append('file', file);
        this.http.post(upload.uploadUrl, form, { responseType: 'text' }).subscribe({
          next: () => {
            this.productForm.image = upload.imageUrl;
            this.imageUploading = false;
            this.sellerNotice = 'Image uploaded securely. Save the product to submit the listing.';
            input.value = '';
          },
          error: () => {
            this.imageUploading = false;
            this.sellerError = 'Image upload failed. Check storage CORS settings and try again.';
            input.value = '';
          }
        });
      },
      error: (e: { status?: number; error?: { message?: string } }) => {
        if (e.status === 401) this.sellerToken = '';
        this.imageUploading = false;
        this.sellerError = e.error?.message || 'Could not prepare a secure image upload.';
        input.value = '';
      }
    });
  }

  loadProducts(): void {
    if (!this.sellerToken) return;
    this.sellerLoading = true; this.sellerError = '';
    this.http.get<{ products: SellerProduct[] }>(this.apiBase + '/sellers/me/products', { headers: this.sellerHeaders() }).subscribe({
      next: (r) => { this.products = r.products || []; this.sellerLoading = false; },
      error: (e: { error?: { message?: string } }) => { this.sellerLoading = false; this.sellerError = e.error?.message || 'Could not load your products.'; }
    });
  }
  saveProduct(): void {
    if (!this.productForm.name.trim() || !this.productForm.category.trim() || !Number.isFinite(Number(this.productForm.price)) || Number(this.productForm.price) < 0 || !Number.isInteger(Number(this.productForm.stock)) || Number(this.productForm.stock) < 0) {
      this.sellerError = 'Enter a product name, category, valid price and whole-number stock.'; return;
    }
    this.sellerLoading = true; this.sellerError = ''; this.sellerNotice = '';
    const payload = { ...this.productForm, sizes: this.productForm.sizes.split(',').map(s => s.trim()).filter(Boolean) };
    const request = this.editingId
      ? this.http.patch(this.apiBase + '/sellers/me/products/' + this.editingId, payload, { headers: this.sellerHeaders() })
      : this.http.post(this.apiBase + '/sellers/me/products', payload, { headers: this.sellerHeaders() });
    request.subscribe({
      next: () => { this.sellerLoading = false; this.sellerNotice = this.editingId ? 'Product updated. Admin controls publication.' : 'Product submitted for admin review.'; this.productForm = emptyProduct(); this.editingId = ''; this.loadProducts(); },
      error: (e: { error?: { message?: string } }) => { this.sellerLoading = false; this.sellerError = e.error?.message || 'Could not save product.'; }
    });
  }
  editProduct(p: SellerProduct): void {
    this.editingId = p._id;
    this.productForm = { name: p.name, category: p.category, description: p.description || '', price: p.price, stock: p.stock, image: p.image || '', sizes: (p.sizes || []).join(', ') };
    this.sellerError = ''; this.sellerNotice = '';
  }
  cancelEdit(): void { this.editingId = ''; this.productForm = emptyProduct(); }
  archiveProduct(p: SellerProduct): void {
    if (!this.sellerToken || !p._id) return;
    this.sellerLoading = true; this.sellerError = '';
    this.http.delete(this.apiBase + '/sellers/me/products/' + p._id, { headers: this.sellerHeaders() }).subscribe({
      next: () => { this.sellerLoading = false; this.sellerNotice = p.name + ' has been hidden from the storefront.'; this.loadProducts(); },
      error: (e: { error?: { message?: string } }) => { this.sellerLoading = false; this.sellerError = e.error?.message || 'Could not hide product.'; }
    });
  }
  sellerLogout(): void { this.sellerToken = ''; this.seller = null; this.products = []; this.sellerEmail = ''; this.cancelEdit(); this.sellerNotice = 'You have signed out.'; }
}
