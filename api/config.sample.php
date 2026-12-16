<?php
// Copy this file to config.php (same folder) on the server and fill it in.
// config.php is listed in .gitignore, so the real password never goes to GitHub.
//
// Hostinger: hPanel → Databases → MySQL Databases shows the database name, user
// and host (usually "localhost").
return [
    'db_host' => 'localhost',
    'db_name' => 'u000000000_cgcc',
    'db_user' => 'u000000000_cgcc',
    'db_pass' => 'CHANGE-ME',

    // Password for signing in to the invoice app. Pick something long.
    'app_password' => 'CHANGE-ME',

    // How long a sign-in lasts, in days.
    'session_days' => 30,
];
