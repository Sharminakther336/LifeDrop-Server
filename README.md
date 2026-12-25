# LifeDrop — Blood Donation Application

**Live Site:** (deploy er por ekhane live link bosbe)
**Client Repository:** https://github.com/Sharminakther336/LifeDrop-Client
**Server Repository:** https://github.com/Sharminakther336/LifeDrop-Server

## Project Overview

LifeDrop is a blood donation web application for Bangladesh. Many patients need blood urgently, but finding a donor of the right blood group in the right area is often difficult. In this application, donors can register with their blood group, district and upazila, and patients or their families can post donation requests. Anyone can search donors by blood group and location, and logged-in users can respond to a request. The application also has a funding page where people can support the platform.

## Main Features

- Registration and login with email and password
- Profile photo upload, blood group, district and upazila selection (64 districts, 495 upazilas)
- Search donors by blood group, district and upazila
- Create, edit and delete blood donation requests
- Public pending donation requests with filter and pagination
- Donation request details page with a Donate confirmation modal
- Role-based dashboard for Admin, Donor and Volunteer
- Donor dashboard with recent requests and request status management
- Admin dashboard with statistics charts, all users management (block/unblock, role change), all donation requests and contact messages
- Volunteer can view all requests and update request status
- Funding page with Stripe payment (test mode)
- AI chatbot for blood donation related questions
- Fully responsive design for mobile, tablet and desktop

## Tools and Technologies Used

### Frontend
- Next.js (App Router)
- React
- Tailwind CSS
- DaisyUI
- Framer Motion (animation)
- Recharts (dashboard charts)
- Lucide React (icons)
- React Hot Toast (notifications)

### Backend
- Node.js
- Express.js
- MongoDB (database)
- BetterAuth with MongoDB adapter (authentication)
- JWT (role-based authorization)
- Stripe (funding payment, test mode)
- ImageBB (profile photo upload)

## NPM Packages

Client: next, react, react-dom, better-auth, mongodb, framer-motion, recharts, lucide-react, react-hot-toast, tailwindcss, daisyui

Server: express, mongodb, cors, dotenv, helmet, morgan, jose, stripe

## How to Run Locally

Client:
1. Go to the client folder and run `npm install`
2. Create a `.env.local` file following `.env.example`
3. Run `npm run dev` and open http://localhost:3000

Server:
1. Go to the server folder and run `npm install`
2. Create a `.env` file following `.env.example`
3. Run `npm run dev` (server runs on http://localhost:5000)

## Note

Funding uses Stripe test mode, so no real money is charged. Test card: 4242 4242 4242 4242.