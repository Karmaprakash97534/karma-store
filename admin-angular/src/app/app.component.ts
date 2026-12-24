import { CommonModule } from '@angular/common';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';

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

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="shell">
      <aside class="sidebar">
        <div class="brand"><span class="brand-mark">K</span><div><strong>KARVIO</strong><small>CONTROL CENTER</small></div></div>
        <p class="nav-label">WORKSPACE</p>
        <a class="nav active">▦ &nbsp; Overview</a>
        <a class="nav">▣ &nbsp; Seller applications</a>
        <a class="nav">▤ &nbsp; Products</a>
        <a class="nav">▧ &nbsp; Orders</a>
        <div class="sidebar-foot">Marketplace administration<br><span>React storefront · Angular admin</span></div>
      </aside>
      <main class="main">
        <header class="topbar"><div><span class="eyebrow">KARVIO / ADMIN</span><h1>Seller applications</h1></div><span class="secure">● Secure workspace</span></header>
        <section class="intro"><div><h2>Seller review queue</h2><p>Review marketplace partner applications before granting seller access.</p></div><span class="count">{{ applications.length }} records</span></section>
        <section class="auth-panel">
          <div><strong>Admin authorization</strong><p>Enter the admin password to load private seller applications.</p></div>
          <div class="auth-controls">
            <input type="password" [(ngModel)]="adminPassword" placeholder="Admin password" (keyup.enter)="loadApplications()">
            <button (click)="loadApplications()" [disabled]="loading">{{ loading ? 'Loading…' : 'Load applications' }}</button>
          </div>
        </section>
        <p class="message error" *ngIf="error">{{ error }}</p>
        <p class="message success" *ngIf="notice">{{ notice }}</p>
        <section class="table-card">
          <div class="table-head"><div><h3>Applications</h3><p>Newest submissions appear first.</p></div><span class="pill">LIVE API</span></div>
          <div class="empty" *ngIf="!applications.length">No applications loaded. Authorize above to view the review queue.</div>
          <div class="table-wrap" *ngIf="applications.length">
            <table><thead><tr><th>BUSINESS</th><th>OWNER</th><th>CONTACT</th><th>STATUS</th><th>SUBMITTED</th><th>REVIEW</th></tr></thead>
              <tbody><tr *ngFor="let item of applications">
                <td><strong>{{ item.businessName }}</strong><small>{{ item.businessAddress }}</small></td>
                <td>{{ item.ownerName }}<small>{{ item.gstin || 'GSTIN not supplied' }}</small></td>
                <td>{{ item.email }}<small>{{ item.phone }}</small></td>
                <td><span class="status" [class.pending]="item.status === 'pending'" [class.approved]="item.status === 'approved'" [class.rejected]="item.status === 'rejected'">{{ item.status }}</span></td>
                <td>{{ item.createdAt | date:'mediumDate' }}</td>
                <td><div class="actions" *ngIf="item.status === 'pending'"><button class="approve" (click)="review(item, 'approved')">Approve</button><button class="reject" (click)="review(item, 'rejected')">Reject</button></div><span *ngIf="item.status !== 'pending'">Reviewed</span></td>
              </tr></tbody>
            </table>
          </div>
        </section>
        <footer>© {{ year }} KARVIO · Admin portal foundation</footer>
      </main>
    </div>
  `
})
export class AppComponent {
  private readonly http = inject(HttpClient);
  readonly year = new Date().getFullYear();
  readonly apiBase = (globalThis as typeof globalThis & { KARVIO_API_URL?: string }).KARVIO_API_URL || 'http://localhost:5000/api/v1';
  adminPassword = '';
  applications: SellerApplication[] = [];
  loading = false;
  error = '';
  notice = '';

  loadApplications(): void {
    if (!this.adminPassword.trim()) {
      this.error = 'Enter the admin password first.';
      return;
    }
    this.loading = true;
    this.error = '';
    this.notice = '';
    const headers = new HttpHeaders({ 'x-admin-password': this.adminPassword });
    this.http.get<{ applications: SellerApplication[] }>(this.apiBase + '/sellers/applications', { headers }).subscribe({
      next: (response) => { this.applications = response.applications || []; this.loading = false; },
      error: (err: { error?: { message?: string } }) => {
        this.loading = false;
        this.error = err.error?.message || 'Unable to load applications. Check API URL and admin password.';
      }
    });
  }

  review(item: SellerApplication, status: 'approved' | 'rejected'): void {
    const headers = new HttpHeaders({ 'x-admin-password': this.adminPassword });
    this.http.patch(this.apiBase + '/sellers/applications/' + item._id + '/status', { status }, { headers }).subscribe({
      next: () => {
        item.status = status;
        this.notice = item.businessName + ' was ' + status + '.';
        this.error = '';
      },
      error: (err: { error?: { message?: string } }) => {
        this.error = err.error?.message || 'Could not update this application.';
      }
    });
  }
}
