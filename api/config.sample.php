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

    // Sending invoice PDFs by email. Gmail: turn on 2-Step Verification for the
    // account, then make an App Password at https://myaccount.google.com/apppasswords
    // and paste it below (not the normal Gmail password).
    // Hostinger mailbox instead: host smtp.hostinger.com, port 465, secure 'ssl',
    // user/pass = that mailbox. Replies still go to the Business info email.
    'smtp' => [
        'host' => 'smtp.gmail.com',
        'port' => 587,
        'secure' => 'tls',          // 'tls' for port 587, 'ssl' for port 465
        'user' => '6t8cougarguy@gmail.com',
        'pass' => 'CHANGE-ME',      // the 16-character App Password
    ],

    // How long a sign-in lasts, in days.
    'session_days' => 30,
];
