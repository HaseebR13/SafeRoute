# Backend

REST API that coordinates all SafeRoute components.

**Technologies:** Python, Flask or FastAPI, MySQL

**Responsibilities:**
- Authentication and role-based access (Dispatcher, Driver, Hospital Admin, System Admin)
- Input validation and emergency lifecycle management
- Calling the ML module for predictions and the C# routing engine for routes
- Storing emergencies, ambulances, hospitals and route results
