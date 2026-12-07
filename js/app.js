// CST3144 Full Stack Development - Coursework Front-End (Vue.js 3)
// Student: Dhvani Patel (M01044472)

// Address of the Express.js back-end.
// When the page is opened locally it uses the local server, otherwise the render.com server.
// >>> Change RENDER_URL to your own render.com address once it is deployed. <<<
const RENDER_URL = "https://m01044472-after-school.onrender.com";
const isLocal = location.protocol === "file:" ||
    location.hostname === "localhost" || location.hostname === "127.0.0.1";
const API_BASE = isLocal ? "http://localhost:3000" : RENDER_URL;

const { createApp } = Vue;

const app = createApp({
    data() {
        return {
            sitename: "Dhvani's After School Club",
            lessons: [],        // lessons currently displayed (all, search results, or one teacher's)
            allLessons: [],     // every lesson, used to show cart details and to work out new spaces
            teachers: [],
            cart: [],           // one lesson _id per space added, e.g. ["id1", "id1", "id2"]
            showLessons: true,  // true = lessons page, false = cart page
            loading: false,
            errorMessage: "",
            orderMessage: "",

            searchText: "",
            searchTimer: null,
            selectedTeacher: "",

            sortAttribute: "topic",
            sortOrder: "asc",
            sortOptions: [
                { value: "topic", label: "Subject" },
                { value: "location", label: "Location" },
                { value: "price", label: "Price" },
                { value: "space", label: "Spaces" }
            ],

            order: { name: "", phone: "" }
        };
    },

    computed: {
        // Sorts a copy of the lessons by the chosen attribute, ascending or descending
        sortedLessons() {
            const attribute = this.sortAttribute;
            const direction = this.sortOrder === "asc" ? 1 : -1;
            const self = this;

            return this.lessons.slice().sort(function (a, b) {
                // For "space" sort by what the user currently sees (spaces left after the cart)
                let valueA = attribute === "space" ? self.spacesLeft(a) : a[attribute];
                let valueB = attribute === "space" ? self.spacesLeft(b) : b[attribute];

                if (typeof valueA === "string") {
                    valueA = valueA.toLowerCase();
                    valueB = valueB.toLowerCase();
                }
                if (valueA > valueB) return 1 * direction;
                if (valueA < valueB) return -1 * direction;
                return 0;
            });
        },

        cartItemCount() {
            return this.cart.length;
        },

        // Groups the cart into { lesson, count } so each lesson is shown once with a quantity
        cartItems() {
            const items = [];
            for (const id of this.cart) {
                let item = items.find(function (i) { return i.lesson._id === id; });
                if (item) {
                    item.count++;
                } else {
                    const lesson = this.findLesson(id);
                    if (lesson) items.push({ lesson: lesson, count: 1 });
                }
            }
            return items;
        },

        cartTotal() {
            return this.cartItems.reduce(function (sum, item) {
                return sum + item.lesson.price * item.count;
            }, 0);
        },

        // Checkout validation with regular expressions
        nameValid() {
            return /^[A-Za-z]+( [A-Za-z]+)*$/.test(this.order.name.trim());
        },
        phoneValid() {
            return /^[0-9]{7,15}$/.test(this.order.phone.trim());
        },
        canCheckout() {
            return this.nameValid && this.phoneValid && this.cartItemCount > 0;
        }
    },

    created() {
        this.fetchLessons();
        this.fetchTeachers();
    },

    methods: {
        imageUrl(lesson) {
            return API_BASE + "/images/" + lesson.image;
        },

        findLesson(id) {
            return this.allLessons.find(function (l) { return l._id === id; });
        },

        // ---------- FETCH: GET all lessons ----------
        fetchLessons() {
            this.loading = true;
            return fetch(API_BASE + "/lessons")
                .then(function (response) {
                    if (!response.ok) throw new Error("GET /lessons failed (" + response.status + ")");
                    return response.json();
                })
                .then((lessons) => {
                    this.allLessons = lessons;
                    this.lessons = lessons;
                    this.errorMessage = "";
                })
                .catch((err) => {
                    this.errorMessage = "Could not load lessons from the server. " + err.message;
                })
                .finally(() => {
                    this.loading = false;
                });
        },

        // ---------- FETCH: GET teachers ----------
        fetchTeachers() {
            fetch(API_BASE + "/teachers")
                .then(function (response) { return response.json(); })
                .then((teachers) => { this.teachers = teachers; })
                .catch(function (err) { console.error("Could not load teachers", err); });
        },

        // ---------- SEARCH (back-end) ----------
        // Waits 300 ms after the user stops typing, then asks the server for matching lessons
        onSearchInput() {
            this.selectedTeacher = "";
            clearTimeout(this.searchTimer);
            this.searchTimer = setTimeout(this.searchLessons, 300);
        },

        searchLessons() {
            const url = API_BASE + "/search?q=" + encodeURIComponent(this.searchText.trim());
            fetch(url)
                .then(function (response) { return response.json(); })
                .then((results) => { this.lessons = results; })
                .catch((err) => { this.errorMessage = "Search failed. " + err.message; });
        },

        // ---------- TEACHERS ----------
        onTeacherChange() {
            this.searchText = "";
            if (this.selectedTeacher === "") {
                this.lessons = this.allLessons;
                return;
            }
            fetch(API_BASE + "/teachers/" + this.selectedTeacher + "/lessons")
                .then(function (response) { return response.json(); })
                .then((lessons) => { this.lessons = lessons; })
                .catch((err) => { this.errorMessage = "Could not load teacher lessons. " + err.message; });
        },

        // ---------- CART ----------
        cartCount(id) {
            return this.cart.filter(function (cartId) { return cartId === id; }).length;
        },

        // Spaces left = spaces in the database minus spaces already in the cart
        spacesLeft(lesson) {
            return lesson.space - this.cartCount(lesson._id);
        },

        canAddToCart(lesson) {
            return this.spacesLeft(lesson) > 0;
        },

        addToCart(lesson) {
            if (this.canAddToCart(lesson)) {
                this.cart.push(lesson._id);
                this.orderMessage = "";
            }
        },

        // Removes ONE space of this lesson; it goes back to the lesson list automatically
        removeFromCart(id) {
            const index = this.cart.indexOf(id);
            if (index !== -1) {
                this.cart.splice(index, 1);
            }
        },

        toggleCart() {
            this.showLessons = !this.showLessons;
        },

        // ---------- CHECKOUT ----------
        // 1. POST the order   2. PUT the new number of spaces for each lesson   3. show a message
        checkout() {
            if (!this.canCheckout) return;

            const items = this.cartItems;
            const orderBody = {
                name: this.order.name.trim(),
                phone: this.order.phone.trim(),
                lessons: items.map(function (item) {
                    return { lessonId: item.lesson._id, spaces: item.count };
                })
            };

            // FETCH: POST new order
            fetch(API_BASE + "/orders", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(orderBody)
            })
                .then(function (response) {
                    if (!response.ok) throw new Error("POST /orders failed (" + response.status + ")");
                    return response.json();
                })
                .then(() => {
                    // FETCH: PUT updated spaces for every lesson in the order (in parallel)
                    const updates = items.map((item) => {
                        return this.updateLesson(item.lesson._id, { space: item.lesson.space - item.count });
                    });
                    return Promise.all(updates);
                })
                .then(() => {
                    this.orderMessage = "Thank you " + orderBody.name + "! Your order has been submitted.";
                    this.cart = [];
                    this.order = { name: "", phone: "" };
                    this.selectedTeacher = "";
                    this.searchText = "";
                    return this.fetchLessons(); // reload so the new spaces are shown
                })
                .catch((err) => {
                    this.errorMessage = "Your order could not be submitted. " + err.message;
                });
        },

        // ---------- FETCH: PUT update any attributes of a lesson ----------
        updateLesson(id, changes) {
            return fetch(API_BASE + "/lessons/" + id, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(changes)
            }).then(function (response) {
                if (!response.ok) throw new Error("PUT /lessons failed (" + response.status + ")");
                return response.json();
            });
        }
    }
});

app.mount("#app");
