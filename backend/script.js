const API_URL = "http://localhost:5000";
let myModal; // To hold the bootstrap modal instance
let currentUser = localStorage.getItem("user_email");
let spaceDetailsModal; // To hold the space details modal instance

document.addEventListener("DOMContentLoaded", () => {
    // Check if we are on the admin page
    if (document.getElementById('adminTabs')) {
        loadAdminDashboard();
    } 
    // Check if we are on the user dashboard page
    else if (currentUser && document.getElementById('login-section')) {
        showDashboard();
    }
    
    // Listen for changes in booking inputs only if they exist on page
    const dateInput = document.getElementById("book-date");
    if (dateInput) {
        dateInput.addEventListener("change", loadSeatAvailability);
        document.getElementById("book-time").addEventListener("change", loadSeatAvailability);
    }
});

// ================= HELPERS =================
function showToast(message, type = 'success') {
    const toastContainer = document.querySelector('.toast-container');
    const toastId = 'toast-' + Date.now();
    const toastIcon = type === 'success' ? '<i class="bi bi-check-circle-fill text-success me-2"></i>' : '<i class="bi bi-exclamation-triangle-fill text-danger me-2"></i>';

    const toastHTML = `
        <div id="${toastId}" class="toast align-items-center" role="alert" aria-live="assertive" aria-atomic="true">
            <div class="d-flex">
                <div class="toast-body">
                    ${toastIcon}
                    ${message}
                </div>
                <button type="button" class="btn-close me-2 m-auto" data-bs-dismiss="toast" aria-label="Close"></button>
            </div>
        </div>
    `;
    toastContainer.insertAdjacentHTML('beforeend', toastHTML);
    const toastElement = document.getElementById(toastId);
    const toast = new bootstrap.Toast(toastElement);
    toast.show();
    toastElement.addEventListener('hidden.bs.toast', () => toastElement.remove());
}

function showSpinner(elementId) {
    document.getElementById(elementId).innerHTML = `
        <div class="spinner-container">
            <div class="spinner-border text-primary" role="status">
                <span class="visually-hidden">Loading...</span>
            </div>
        </div>`;
}

// ================= AUTHENTICATION =================
async function sendOtp() {
    const email = document.getElementById("email-input").value.trim();
    if (!email) return showToast("Please enter an email address.", 'danger');

    const res = await fetch(`${API_URL}/send-otp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email })
    });

    if (res.ok) {
        document.getElementById("step-1").classList.add("d-none");
        document.getElementById("step-2").classList.remove("d-none");
        showToast("OTP sent! Check your email or backend console.");
    } else {
        showToast("Error sending OTP. Please try again.", 'danger');
    }
}

async function verifyOtp() {
    const email = document.getElementById("email-input").value.trim();
    const otp = document.getElementById("otp-input").value.trim();

    const res = await fetch(`${API_URL}/verify-otp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, otp })
    });

    const data = await res.json();
    if (res.ok) {
        // Use verified data from backend
        currentUser = data.user.email;
         localStorage.setItem("user_email", data.user.email);
        localStorage.setItem("user_role", data.role);
        localStorage.setItem("is_admin", data.isAdmin); // Store admin status
        showDashboard();
    } else {
        showToast(data.error || "Invalid OTP. Please try again.", 'danger');
    }
}

async function logout() {
    // Notify backend to clear session cookie
    try {
        await fetch(`${API_URL}/logout`, { method: "POST" });
    } catch (err) {
        console.error("Logout error", err);
    }
    
    localStorage.removeItem("user_email");
    localStorage.removeItem("user_role");
    localStorage.removeItem("is_admin");
    location.reload();
}

function showDashboard() {
    document.getElementById("login-section").classList.add("d-none");
     document.getElementById("dashboard-section").classList.remove("d-none");
    document.getElementById("user-info").classList.remove("d-none");

    document.getElementById("user-email").innerText = currentUser;
    loadSpaces();
    loadWishlist(); // Load wishlist on dashboard display
    loadRecommendations();


    // Show admin panel link in navbar only for admins
    const isAdmin = localStorage.getItem("is_admin") === "true";
    const adminLink = document.getElementById("admin-panel-link");
    if (adminLink) {
    if (isAdmin) {
        adminLink.classList.remove('d-none');
    } else {
        adminLink.classList.add('d-none');
    }
    }
}

// ================= SPACES =================
async function loadSpaces(floor = "") {
    showSpinner('spaces-list');
    let url = `${API_URL}/spaces`;
    if (floor) url += `?floor=${floor}`;
    const res = await fetch(url);
    const spaces = await res.json();
    renderSpaces(spaces, "spaces-list");
}

async function searchSpaces() {
    showSpinner('spaces-list');
    const query = document.getElementById("search-input").value;
    const res = await fetch(`${API_URL}/search?q=${query}`);
    const spaces = await res.json();
    renderSpaces(spaces, "spaces-list");
}

function filterSpacesByFloor() {
    const selectedFloor = document.getElementById("floor-filter").value;
    loadSpaces(selectedFloor);
}

async function loadRecommendations() {
    showSpinner('recommendations-list');
    const res = await fetch(`${API_URL}/recommend/${currentUser}`);
    const spaces = await res.json();
    renderSpaces(spaces, "recommendations-list");
}

async function renderSpaces(spaces, elementId) {
    const container = document.getElementById(elementId);
    container.innerHTML = "";

    if (!spaces || spaces.length === 0) {
        container.innerHTML = `<p class="text-center text-muted">No spaces found.</p>`;
        return;
    }
    
    // Fetch user's wishlist to mark spaces
    let userWishlist = [];
    if (currentUser) {
        const wishlistRes = await fetch(`${API_URL}/api/wishlist/${currentUser}`);
        if (wishlistRes.ok) {
            userWishlist = await wishlistRes.json();
        }
    }

    const wishlistSpaceIds = new Set(userWishlist.map(item => item.space_id));

    spaces.forEach(space => {
        const isWishlisted = wishlistSpaceIds.has(space._id);
        const wishlistIconClass = isWishlisted ? 'bi-heart-fill text-danger' : 'bi-heart';
        const imageUrl = space.images && space.images.length > 0 ? space.images[0] : `https://images.unsplash.com/photo-1497366811353-6870744d04b2?auto=format&fit=crop&w=400&q=80`;
        container.innerHTML += `
            <div class="col-md-4 mb-3">
                <div class="card">
                    <img src="${imageUrl}" class="card-img-top space-card-image" alt="${space.name}">
                    <div class="card-body">
                        <div class="d-flex justify-content-between align-items-center mb-2">
                            <h5 class="card-title mb-0">${space.name}</h5>
                            <button class="btn btn-link p-0 wishlist-btn" onclick="toggleWishlist('${space._id}', this)">
                                <i class="bi ${wishlistIconClass}" style="font-size: 1.5rem;"></i>
                            </button>
                        </div>
                        <p class="card-subtitle mb-2 text-muted">${space.type} | Floor: ${space.floor}</p>
                        <p class="card-text">Capacity: ${space.capacity} | Price: $${space.price}</p>
                        <div class="d-flex justify-content-between mt-3">
                            <button class="btn btn-primary btn-sm" onclick="openBookingModal('${space._id}')">Book Now</button>
                            <button class="btn btn-outline-secondary btn-sm" onclick="openSpaceDetailsModal('${space._id}')">View Details</button>
                        </div>
                    </div>
                </div>
            </div>
        `;
    });
}

async function openSpaceDetailsModal(spaceId) {
    const res = await fetch(`${API_URL}/spaces/${spaceId}`);
    const space = await res.json();

    if (!space) {
        showToast("Space details not found.", 'danger');
        return;
    }

    document.getElementById('space-details-name').innerText = space.name;
    document.getElementById('space-details-info').innerText = `${space.type} | Floor: ${space.floor} | Capacity: ${space.capacity} | Price: $${space.price}`;
    // document.getElementById('space-details-description').innerText = space.description || 'A versatile and modern workspace designed for productivity and collaboration. Equipped with high-speed internet, ergonomic furniture, and ample natural light.';

    const carouselInner = document.querySelector('#space-details-images .carousel-inner');
    carouselInner.innerHTML = '';

    if (space.images && space.images.length > 0) {
        space.images.forEach((image, index) => {
            const activeClass = index === 0 ? 'active' : '';
            carouselInner.innerHTML += `
                <div class="carousel-item ${activeClass}">
                    <img src="${image}" class="d-block w-100" alt="Space Image ${index + 1}">
                </div>
            `;
        });
    } else {
        carouselInner.innerHTML = `
            <div class="carousel-item active">
                <img src="https://images.unsplash.com/photo-1497366811353-6870744d04b2?auto=format&fit=crop&w=800&q=80" class="d-block w-100" alt="No Images Available">
            </div>
        `;
    }

    spaceDetailsModal = new bootstrap.Modal(document.getElementById('spaceDetailsModal'));
    spaceDetailsModal.show();
}

// ================= BOOKING =================
let selectedSpaceId = null;
let selectedSeatId = null;
let currentSpaceRows = 5;
let currentSpaceCols = 5;

async function openBookingModal(spaceId) {
    selectedSpaceId = spaceId;
    selectedSeatId = null;
    
    // Fetch space details to get dimensions
    const res = await fetch(`${API_URL}/spaces/${spaceId}`);
    const space = await res.json();
    currentSpaceRows = space.rows || 5;
    currentSpaceCols = space.cols || 5;

    // Set default date if not set
    if(!document.getElementById("book-date").value) {
        document.getElementById("book-date").valueAsDate = new Date();
    }

    loadSeatAvailability();

    myModal = new bootstrap.Modal(document.getElementById('bookingModal'));
    myModal.show();
}

async function loadSeatAvailability() {
    const date = document.getElementById("book-date").value;
    const time = document.getElementById("book-time").value;
    const container = document.getElementById("seat-map-container");

    if (!date || !time || !selectedSpaceId) return;

    container.innerHTML = '<div class="spinner-border spinner-border-sm text-primary" role="status"></div> Loading seats...';

    // Fetch booked seats
    const res = await fetch(`${API_URL}/bookings/check?space_id=${selectedSpaceId}&date=${date}&time_slot=${time}`);
    const bookedSeats = await res.json();

    renderSeatMap(currentSpaceRows, currentSpaceCols, bookedSeats);
}

function renderSeatMap(rows, cols, bookedSeats) {
    const container = document.getElementById("seat-map-container");
    container.innerHTML = "";
    
    const grid = document.createElement("div");
    grid.className = "seat-grid";
    grid.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;

    for (let r = 1; r <= rows; r++) {
        for (let c = 1; c <= cols; c++) {
            const seatId = `R${r}C${c}`;
            const isBooked = bookedSeats.includes(seatId);
            const seat = document.createElement("div");
            
            seat.className = `seat ${isBooked ? 'occupied' : ''} ${selectedSeatId === seatId ? 'selected' : ''}`;
            seat.innerText = `${r}-${c}`;
            
            if (!isBooked) {
                seat.onclick = () => {
                    // Deselect previous
                    document.querySelectorAll('.seat.selected').forEach(el => el.classList.remove('selected'));
                    // Select new
                    selectedSeatId = seatId;
                    seat.classList.add('selected');
                };
            }
            grid.appendChild(seat);
        }
    }
    container.appendChild(grid);
}

async function confirmBooking() {
    const date = document.getElementById("book-date").value;
    const time = document.getElementById("book-time").value;

    if (!date) return showToast("Please select a date.", 'danger');
    if (!selectedSeatId) return showToast("Please select a seat.", 'danger');

    const res = await fetch(`${API_URL}/book`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            user_id: currentUser,
            space_id: selectedSpaceId,
            date,
            time_slot: time,
            seat_id: selectedSeatId
        })
    });

    const data = await res.json();
    if (res.ok) {
        showToast("Booking Confirmed!");
        myModal.hide();
        loadBookings();
        loadRecommendations(); // Refresh recommendations after a new booking
    } else {
        showToast(data.error || "Booking failed. Please try again.", 'danger');
    }
}

async function loadBookings() {
    showSpinner('bookings-list');
    const res = await fetch(`${API_URL}/my-bookings/${currentUser}`);
    const bookings = await res.json();
    const container = document.getElementById("bookings-list");
    container.innerHTML = "";

    const spaceMap = await fetchSpaceNames(bookings);

    if (bookings.length === 0) {
        container.innerHTML = "<p class='text-center'>No bookings found.</p>";
        return;
    }
    
    bookings.forEach(b => {
        const qrUrl = `${API_URL}/${b.qr_code}`; 
        
        container.innerHTML += `
            <div class="list-group-item booking-item">
                <div class="d-flex w-100 justify-content-between">
                    <h5 class="mb-1">Booking for ${b.date}</h5>
                    <small><span class="badge rounded-pill text-bg-${b.status === 'booked' ? 'success' : 'secondary'}">${b.status}</span></small> | <span>${spaceMap[b.space_id] || 'Unknown Space'}</span>
                </div>
                <p class="mb-1">Time: ${b.time_slot} | Seat: ${b.seat_id || 'Any'}</p>
                <div class="text-end">
                    ${b.qr_code && b.status === 'booked' ? `<img src="${qrUrl}" class="qr-code mt-2" alt="QR Code">` : ''}
                    <br>
                    ${b.status === 'booked' ? `<button class="btn btn-danger btn-sm" onclick="cancelBooking('${b._id}')">Cancel</button>` : ''}
                </div>
            </div>
        `;
    });
}


async function cancelBooking(id) {
    if (!confirm("Are you sure?")) return;
    const res = await fetch(`${API_URL}/cancel/${id}`, { method: "DELETE" });
    if (res.ok) {
        showToast("Booking successfully cancelled.");
    } else {
        showToast("Failed to cancel booking.", 'danger');
    }
    loadBookings();
}

// Helper to fetch space names for bookings
async function fetchSpaceNames(bookings) {
    const spaceIds = [...new Set(bookings.map(b => b.space_id))];
    const spaceMap = {};
    for (const id of spaceIds) {
        try {
            const res = await fetch(`${API_URL}/spaces/${id}`);
            if (res.ok) {
                const space = await res.json();
                spaceMap[id] = space.name;
            } else {
                spaceMap[id] = 'Unknown Space';
            }
        } catch (error) {
            console.error(`Error fetching space ${id}:`, error);
            spaceMap[id] = 'Unknown Space';
        }
    }
    return spaceMap;
}

// ================= WISHLIST =================
async function toggleWishlist(spaceId, buttonElement) {
    if (!currentUser) {
        showToast("Please log in to manage your wishlist.", 'danger');
        return;
    }

    const isWishlisted = buttonElement.querySelector('i').classList.contains('bi-heart-fill');
    let res;
    if (isWishlisted) {
        // Remove from wishlist
        res = await fetch(`${API_URL}/api/wishlist/${currentUser}/${spaceId}`, { method: "DELETE" });
    } else {
        // Add to wishlist
        res = await fetch(`${API_URL}/api/wishlist`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ user_id: currentUser, space_id: spaceId })
        });
    }

    if (res.ok) {
        showToast(isWishlisted ? "Removed from wishlist!" : "Added to wishlist!");
        buttonElement.querySelector('i').classList.toggle('bi-heart-fill');
        buttonElement.querySelector('i').classList.toggle('text-danger');
        buttonElement.querySelector('i').classList.toggle('bi-heart');
        loadWishlist(); // Refresh wishlist tab if active
    } else {
        const data = await res.json();
        showToast(data.error || "Failed to update wishlist.", 'danger');
    }
}

async function loadWishlist() {
    showSpinner('wishlist-items');
    const res = await fetch(`${API_URL}/api/wishlist/${currentUser}`);
    const wishlistItems = await res.json();
    renderWishlist(wishlistItems, "wishlist-items");
}

async function renderWishlist(wishlistItems, elementId) {
    const container = document.getElementById(elementId);
    container.innerHTML = "";

    if (!wishlistItems || wishlistItems.length === 0) {
        container.innerHTML = `<p class="text-center text-muted">Your wishlist is empty.</p>`;
        return;
    }

    // Fetch details for each space in the wishlist
    const spaceDetailsPromises = wishlistItems.map(item => fetch(`${API_URL}/spaces/${item.space_id}`).then(res => res.json()));
    const spaces = await Promise.all(spaceDetailsPromises);

    spaces.forEach(space => {
        if (space && !space.error) { // Ensure space details were fetched successfully
            const imageUrl = space.images && space.images.length > 0 ? space.images[0] : `https://images.unsplash.com/photo-1497366811353-6870744d04b2?auto=format&fit=crop&w=400&q=80`;
            container.innerHTML += `
                <div class="col-md-4 mb-3">
                    <div class="card">
                        <img src="${imageUrl}" class="card-img-top space-card-image" alt="${space.name}">
                        <div class="card-body">
                            <div class="d-flex justify-content-between align-items-center mb-2">
                                <h5 class="card-title mb-0">${space.name}</h5>
                                <button class="btn btn-link p-0 wishlist-btn" onclick="toggleWishlist('${space._id}', this)">
                                    <i class="bi bi-heart-fill text-danger" style="font-size: 1.5rem;"></i>
                                </button>
                            </div>
                            <p class="card-subtitle mb-2 text-muted">${space.type} | Floor: ${space.floor}</p>
                            <p class="card-text">Capacity: ${space.capacity} | Price: $${space.price}</p>
                            <div class="d-flex justify-content-between mt-3">
                                <button class="btn btn-primary btn-sm" onclick="openBookingModal('${space._id}')">Book Now</button>
                                <button class="btn btn-outline-secondary btn-sm" onclick="openSpaceDetailsModal('${space._id}')">View Details</button>
                            </div>
                        </div>
                    </div>
                </div>
            `;
        }
    });
}

// ================= ADMIN =================
async function loadAdminDashboard() {
    // Inject Professional Dashboard Structure if it doesn't exist
    ensureAdminDashboardLayout();
    
    // Load data
    loadAdminStats();
    loadAdminBookings();
    loadAdminUsers();
    loadAdminSpaces();
}

function ensureAdminDashboardLayout() {
    const adminTabs = document.getElementById('adminTabs');
    if (!adminTabs) return;

    // Check if we already injected the stats row
    if (document.getElementById('admin-stats-row')) return;

    // Create Stats Row
    const statsHTML = `
        <div class="d-flex justify-content-between align-items-center mb-4">
            <h2 class="h4">Admin Dashboard</h2>
            <div>
                <button class="btn btn-outline-primary me-2" onclick="showDashboard()">
                    <i class="bi bi-laptop"></i> View User Panel
                </button>
                <button class="btn btn-primary" onclick="loadAdminStats(); loadAdminBookings();">
                    <i class="bi bi-arrow-clockwise"></i> Refresh Data
                </button>
            </div>
        </div>
        
        <div id="admin-stats-row" class="row g-3 mb-5">
            <!-- Stats cards will be injected here -->
            <div class="col-12 text-center"><div class="spinner-border text-primary"></div></div>
        </div>

        <!-- Bookings Section -->
        <div class="card shadow-sm border-0 mb-5">
            <div class="card-header bg-white py-3">
                <h5 class="mb-0 fw-bold"><i class="bi bi-calendar-check text-primary me-2"></i>Recent Bookings</h5>
            </div>
            <div class="card-body p-0">
                <div class="table-responsive">
                    <table class="table table-hover align-middle mb-0">
                        <thead class="table-light">
                            <tr>
                                <th class="ps-4">User</th>
                                <th>Workspace</th>
                                <th>Date & Time</th>
                                <th>Seat</th>
                                <th>Status</th>
                                <th class="text-end pe-4">Actions</th>
                            </tr>
                        </thead>
                        <tbody id="admin-bookings-table-body">
                            <tr><td colspan="6" class="text-center py-4 text-muted">Loading bookings...</td></tr>
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    `;

    // Insert before the existing tabs
    const container = document.createElement('div');
    container.innerHTML = statsHTML;
    adminTabs.parentNode.insertBefore(container, adminTabs);
}

async function loadAdminStats() {
    try {
        const res = await fetch(`${API_URL}/api/admin/stats`);
        if (res.ok) {
            const stats = await res.json();
            const statsContainer = document.getElementById('admin-stats-row');
            
            const createCard = (title, value, icon, color) => `
                <div class="col-md-3">
                    <div class="card border-0 shadow-sm h-100 border-start border-4 border-${color}">
                        <div class="card-body">
                            <div class="d-flex justify-content-between align-items-center">
                                <div>
                                    <p class="text-muted mb-1 small text-uppercase fw-bold">${title}</p>
                                    <h3 class="mb-0 fw-bold">${value}</h3>
                                </div>
                                <div class="bg-${color} bg-opacity-10 p-3 rounded-circle text-${color}">
                                    <i class="bi ${icon} fs-4"></i>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            `;

            statsContainer.innerHTML = 
                createCard('Total Users', stats.users, 'bi-people-fill', 'info') +
                createCard('Total Spaces', stats.spaces, 'bi-building', 'primary') +
                createCard('Total Bookings', stats.bookings, 'bi-journal-bookmark-fill', 'success') +
                createCard('Active Now', stats.active_bookings, 'bi-activity', 'warning');
        }
    } catch (e) {
        console.error("Failed to load stats", e);
    }
}

async function loadAdminBookings() {
    const tbody = document.getElementById('admin-bookings-table-body');
    if(!tbody) return;
    
    try {
        const res = await fetch(`${API_URL}/api/admin/all-bookings`);
        if(res.ok) {
            const bookings = await res.json();
            tbody.innerHTML = '';
            
            if(bookings.length === 0) {
                tbody.innerHTML = `<tr><td colspan="6" class="text-center py-4 text-muted">No bookings found.</td></tr>`;
                return;
            }

            bookings.forEach(b => {
                let statusBadge;
                if (b.status === 'booked') statusBadge = `<span class="badge bg-success bg-opacity-10 text-success rounded-pill px-3">Confirmed</span>`;
                else if (b.status === 'refunded') statusBadge = `<span class="badge bg-info bg-opacity-10 text-info rounded-pill px-3">Refunded</span>`;
                else statusBadge = `<span class="badge bg-secondary bg-opacity-10 text-secondary rounded-pill px-3">${b.status}</span>`;

                let actionBtn = '<span class="text-muted small">-</span>';
                if (b.status === 'booked') actionBtn = `<button class="btn btn-sm btn-outline-danger" onclick="cancelBooking('${b._id}')" title="Cancel Booking"><i class="bi bi-x-lg"></i></button>`;
                else if (b.status === 'cancelled') actionBtn = `<button class="btn btn-sm btn-outline-info" onclick="processRefund('${b._id}')" title="Refund Booking"><i class="bi bi-currency-dollar"></i> Refund</button>`;

                tbody.innerHTML += `
                    <tr>
                        <td class="ps-4">
                            <div class="d-flex align-items-center">
                                <div class="bg-light rounded-circle p-2 me-2"><i class="bi bi-person text-secondary"></i></div>
                                <span class="fw-bold text-dark">${b.user_email}</span>
                            </div>
                        </td>
                        <td>${b.space_name}</td>
                        <td>
                            <div class="small fw-bold">${b.date}</div>
                            <div class="small text-muted">${b.time_slot}</div>
                        </td>
                        <td><span class="badge bg-light text-dark border">${b.seat_id}</span></td>
                        <td>${statusBadge}</td>
                        <td class="text-end pe-4">
                            ${actionBtn}
                        </td>
                    </tr>
                `;
            });
        }
    } catch (e) {
        tbody.innerHTML = `<tr><td colspan="6" class="text-center text-danger py-3">Error loading bookings.</td></tr>`;
    }
}

async function processRefund(bookingId) {
    if(!confirm("Are you sure you want to mark this booking as refunded?")) return;
    const res = await fetch(`${API_URL}/api/admin/bookings/${bookingId}/refund`, { method: "POST" });
    if(res.ok) {
        showToast("Booking refunded successfully.");
        loadAdminBookings();
    }
}

async function loadAdminUsers() {
    const searchInput = document.getElementById("user-search-input");
    const query = searchInput ? searchInput.value.trim() : "";
    const res = await fetch(`${API_URL}/api/admin/users?q=${encodeURIComponent(query)}`);
    if (res.ok) {
        const users = await res.json();
        document.getElementById('total-users-count').innerText = users.length;
        const tbody = document.getElementById('users-table-body');
        tbody.innerHTML = '';
        users.forEach(user => {
            const isBlocked = user.blocked === true;
            const statusBadge = isBlocked 
                ? `<span class="badge bg-danger">Blocked</span>` 
                : (user.verified ? `<span class="badge bg-success">Verified</span>` : `<span class="badge bg-warning">Pending</span>`);
            
            const blockBtn = isBlocked 
                ? `<button class="btn btn-sm btn-outline-success me-1" onclick="toggleUserBlock('${user._id}', false)" title="Unblock"><i class="bi bi-unlock"></i></button>`
                : `<button class="btn btn-sm btn-outline-warning me-1" onclick="toggleUserBlock('${user._id}', true)" title="Block"><i class="bi bi-slash-circle"></i></button>`;

            tbody.innerHTML += `
                <tr>
                    <td class="ps-4 fw-bold">${user.email}</td>
                    <td><span class="badge bg-${user.role === 'admin' ? 'danger' : 'info'}">${user.role || 'user'}</span></td>
                    <td>${statusBadge}</td>
                    <td>
                        ${user.role !== 'admin' ? 
                        `${blockBtn}<button class="btn btn-sm btn-outline-danger" onclick="deleteUser('${user._id}')">
                            <i class="bi bi-trash"></i> Delete
                        </button>` : '<small class="text-muted">Admin</small>'}
                    </td>
                </tr>
            `;
        });
    }
}

async function toggleUserBlock(userId, block) {
    if(!confirm(`Are you sure you want to ${block ? 'block' : 'unblock'} this user?`)) return;
    const res = await fetch(`${API_URL}/api/admin/users/${userId}/block`, { method: "POST" });
    if(res.ok) {
        showToast(`User ${block ? 'blocked' : 'unblocked'} successfully.`);
        loadAdminUsers();
    } else {
        showToast("Action failed.", "danger");
    }
}

async function deleteUser(userId) {
    if (!confirm("Are you sure you want to delete this user? This action cannot be undone.")) return;
    const res = await fetch(`${API_URL}/api/admin/users/${userId}`, { method: 'DELETE' });
    if (res.ok) {
        showToast('User deleted successfully.');
        loadAdminUsers();
    } else {
        showToast('Failed to delete user.', 'danger');
    }
}

async function loadAdminSpaces() {
    const res = await fetch(`${API_URL}/spaces`);
    if (res.ok) {
        const spaces = await res.json();
        document.getElementById('total-spaces-count').innerText = spaces.length;
        const container = document.getElementById('admin-spaces-list');
        container.innerHTML = '';
        spaces.forEach(space => {
            const imageUrl = space.images && space.images.length > 0 ? space.images[0] : 'https://images.unsplash.com/photo-1497366811353-6870744d04b2?auto=format&fit=crop&w=400&q=80';
            // Pass valid JSON to onclick
            const spaceData = JSON.stringify(space).replace(/"/g, '&quot;');
            container.innerHTML += `
                <div class="col-md-4 mb-3">
                    <div class="card h-100 shadow-sm">
                        <div class="position-relative">
                            <img src="${imageUrl}" class="card-img-top" style="height: 160px; object-fit: cover;">
                            <span class="position-absolute top-0 end-0 badge bg-primary m-2">${space.type}</span>
                        </div>
                        <div class="card-body">
                            <h5 class="card-title">${space.name}</h5>
                            <p class="card-text small text-muted mb-2">Floor: ${space.floor} | Capacity: ${space.capacity}</p>
                            <h6 class="text-primary fw-bold">$${space.price} <small class="text-muted fw-normal">/ day</small></h6>
                        </div>
                        <div class="card-footer bg-white d-flex justify-content-between">
                            <button class="btn btn-sm btn-outline-primary" onclick="editSpace(${spaceData})"><i class="bi bi-pencil-square"></i> Edit</button>
                            <button class="btn btn-sm btn-outline-danger" onclick="deleteSpace('${space._id}')"><i class="bi bi-trash"></i> Delete</button>
                        </div>
                    </div>
                </div>
            `;
        });
    }
}

function toggleAddSpaceForm(show) {
    const form = document.getElementById('space-form-card');
    if (show) {
        form.classList.remove('d-none');
        if (!document.getElementById('admin-space-id').value) {
             // Only clear if opening fresh, not if edit was clicked and then toggle called
             // Actually editSpace sets values, so we should clear if we are clicking "Add New"
             // We handle clearing in save or explictly when clicking Add button by passed param logic if needed
             // For simplicity, we assume "Add New Space" button clears form:
             if(document.getElementById('space-form-title').innerText !== 'Edit Space') {
                 clearSpaceForm();
             }
        }
    } else {
        form.classList.add('d-none');
        clearSpaceForm();
    }
}

function clearSpaceForm() {
    document.getElementById('space-form-title').innerText = 'Add New Space';
    document.getElementById('admin-space-id').value = '';
    document.getElementById('admin-space-name').value = '';
    document.getElementById('admin-space-type').value = 'Open Desk';
    document.getElementById('admin-space-floor').value = '';
    document.getElementById('admin-space-capacity').value = '';
    document.getElementById('admin-space-price').value = '';
    document.getElementById('admin-space-images').value = '';
}

function editSpace(space) {
    document.getElementById('space-form-card').classList.remove('d-none');
    document.getElementById('space-form-title').innerText = 'Edit Space';
    
    document.getElementById('admin-space-id').value = space._id;
    document.getElementById('admin-space-name').value = space.name;
    document.getElementById('admin-space-type').value = space.type;
    document.getElementById('admin-space-floor').value = space.floor;
    document.getElementById('admin-space-capacity').value = space.capacity;
    document.getElementById('admin-space-price').value = space.price;
    document.getElementById('admin-space-images').value = space.images ? space.images.join(', ') : '';
    
    document.getElementById('space-form-card').scrollIntoView({ behavior: 'smooth' });
}

async function saveSpace() {
    const id = document.getElementById("admin-space-id").value;
    const name = document.getElementById("admin-space-name").value;
    const type = document.getElementById("admin-space-type").value;
    const floor = document.getElementById("admin-space-floor").value;
    const capacity = document.getElementById("admin-space-capacity").value;
    const price = document.getElementById("admin-space-price").value;
    const imagesInput = document.getElementById("admin-space-images").value;
    let images = imagesInput.split(',').map(img => img.trim()).filter(img => img);

    if (!name || !type || !floor || !capacity || !price) {
        return showToast("Please fill all fields.", 'danger');
    }

    // Validation for positive values
    if (parseInt(floor) < 0 || parseInt(capacity) < 1) {
        return showToast("Floor and Capacity must be positive values.", 'danger');
    }

    const priceValue = parseFloat(price);
    if (isNaN(priceValue) || priceValue < 1 || priceValue > 10000) {
        return showToast("Price amount must be between 1 and 10000.", 'danger');
    }

    // Automatic Image Assignment if empty
    if (images.length === 0) {
        images = ['https://images.unsplash.com/photo-1497366811353-6870744d04b2?auto=format&fit=crop&w=400&q=80'];
    }

    const payload = { name, type, floor, capacity, price, rows: 5, cols: 5, images };
    
    let url = `${API_URL}/api/admin/add-space`;
    let method = "POST";
    
    if (id) {
        url = `${API_URL}/api/admin/spaces/${id}`;
        method = "PUT";
    }

    const res = await fetch(url, {
        method: method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
    });

    if (res.ok) {
        showToast(id ? "Space updated successfully!" : "New workspace added!");
        toggleAddSpaceForm(false);
        loadAdminSpaces();
    } else {
        showToast("Operation failed.", 'danger');
    }
}

async function deleteSpace(id) {
    if (!confirm("Are you sure you want to delete this workspace?")) return;
    const res = await fetch(`${API_URL}/api/admin/spaces/${id}`, { method: 'DELETE' });
    if (res.ok) {
        showToast('Workspace deleted successfully.');
        loadAdminSpaces();
    } else {
        showToast('Failed to delete workspace.', 'danger');
    }
}