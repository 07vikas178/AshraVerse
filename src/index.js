
const express = require('express');
const mongoose=require("mongoose");
const path = require('path');
const bcrypt = require('bcrypt');
const session = require('express-session');
const collection = require('./config');
const Donation = require('./mongodb');
const PDFDocument = require('pdfkit');
const fs = require('fs');
const app = express();
const nodemailer = require('nodemailer');
const bodyParser = require('body-parser');

app.use(express.urlencoded({ extended: true }));
app.use(express.json());


app.use(
    session({
        secret: 'your-secret-key',
        resave: true,
        saveUninitialized: true
    })
);

app.set('view engine', 'ejs');
app.use(express.static('public'));

app.get('/', (req, res) => {
    res.render('login');
});

app.get('/signup', (req, res) => {
    res.render('signup');
});

app.get('/login', (req, res) => {
    res.render('login');
});

app.get('/see-donations', async (req, res) => {
    try {
    
        const allDonations = await Donation.find({});
        
        res.render('see-donations', { donations: allDonations });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Error fetching donations: ' + error.message });
    }
});

app.get('/generate-certification',(req,res)=>{
    res.render('generate-certification');
});


app.post('/login', async (req, res) => {
    try {
        const formData = JSON.parse(JSON.stringify(req.body)); // Flatten to plain object
        const { username, password } = formData;

        console.log("Login username:", username);

        const check = await collection.findOne({ username });
        console.log("User found:", check);

        if (!check) {
            return res.send('Username cannot be found');
        }

        const isPasswordMatch = await bcrypt.compare(password, check.password); // fixed here

        if (isPasswordMatch) {
            req.session.user = check;
            return res.render('home');
        } else {
            return res.send('Wrong password');
        }
    } catch (error) {
        console.error("Login error:", error);
        return res.send('Wrong details entered. Please enter correct credentials.');
    }
});


app.get('/logout', (req, res) => {
    req.session.destroy((err) => {
        if (err) {
            console.error(err);
        }
        res.redirect('/');
    });
});

app.get('/home', (req, res) => {
    if (!req.session.user) {
        return res.redirect('/');
    }

    res.render('home');
});

app.post('/home', async (req, res) => {
    const data = {
        name: req.body.name,
        userid: req.body.userid,
        mobileNumber: req.body.mobno,
        email: req.body.email,
        donationType: req.body.donation,
        address: req.body.adress,
        message: req.body.text
    };

    try {
        const userData = await Donation.insertMany(data);
        console.log(userData);
        res.send('suceesfully submitted!!');
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Error submitting donation: ' + error.message });
    }
});

app.post('/signup', async (req, res) => {
    try {
        const existingUser = await collection.findOne({ username: req.body.username });
        if (existingUser) {
            return res.send('Username already exists. Please choose a different one.');
        }

        const hashedPassword = await bcrypt.hash(req.body.password, 10);

        const newUser = new collection({
            name: req.body.name,
            username: req.body.username,
            password: hashedPassword
        });

        await newUser.save();

        res.send('successfully registered');
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Error registering user: ' + error.message });
    }
});

app.post('/generate-certification', async (req, res) => {

    const { userid } = req.body;
    const donor = await Donation.findOne({ userid });
    const fileName = `certificate_${donor.userid}.pdf`;
    const filePath = `./public/certificates/${fileName}`;
    fs.mkdirSync('./public/certificates', { recursive: true });

    const doc = new PDFDocument();
    const writeStream = fs.createWriteStream(filePath);
    doc.pipe(writeStream);

    doc.fontSize(26).text('Certificate of Appreciation', { align: 'center' }).moveDown();
    doc.fontSize(18).text(`This is to certify that`, { align: 'center' }).moveDown();
    doc.fontSize(22).text(`${donor.name}`, { align: 'center', underline: true }).moveDown();
    doc.fontSize(16).text(`Has generously contributed by donating ${donor.donationType} to VPS Foundation.`, { align: 'center' }).moveDown();
    doc.fontSize(18).text('Thank You',{align:'center'}).moveDown();
    doc.end();

    writeStream.on('finish', () => {
        res.download(filePath, fileName);
    });
});


app.post('/email-certification', async (req, res) => {
    const { userid } = req.body;

    try {
        // Fetch donor details from the database using userid
        const donor = await Donation.findOne({ userid });
        if (!donor || !donor.email) {
            return res.status(400).send('No valid recipient email found.');
        }

        const fileName = `certificate_${donor.userid}.pdf`;
        const filePath = `./public/certificates/${fileName}`;
        fs.mkdirSync('./public/certificates', { recursive: true });

        // Generate certificate PDF
        const doc = new PDFDocument();
        const writeStream = fs.createWriteStream(filePath);
        doc.pipe(writeStream);

        doc.fontSize(26).text('Certificate of Appreciation', { align: 'center' }).moveDown();
        doc.fontSize(18).text(`This is to certify that`, { align: 'center' }).moveDown();
        doc.fontSize(22).text(`${donor.name}`, { align: 'center', underline: true }).moveDown();
        doc.fontSize(16).text(`Has generously contributed by donating ${donor.donationType} to VPS Foundation.`, { align: 'center' }).moveDown();
        doc.fontSize(18).text('Thank You',{align:'center'}).moveDown();
        doc.end();

        writeStream.on('finish', async () => {
            // Configure nodemailer
            const transporter = nodemailer.createTransport({
                service: 'gmail',
                auth: {
                    user: 'vpsfoundationbglr@gmail.com',
                    pass: 'giqb ydrp ojzk ngdo', // Make sure this is the correct app password
                },
            });

            const mailOptions = {
                from: 'vpsfoundationbglr@gmail.com',
                to: donor.email, // Ensure this is correctly populated
                subject: 'Certificate of Appreciation',
                text: 'Please find your certificate of appreciation attached.',
                attachments: [
                    {
                        filename: fileName,
                        path: filePath,
                    },
                ],
            };

            try {
                await transporter.sendMail(mailOptions);
                res.send('Certificate emailed successfully.');
            } catch (error) {
                console.error('Error sending email:', error);
                res.status(500).send('Error sending email.');
            }
        });
    } catch (error) {
        console.error('Error in email-certification route:', error);
        res.status(500).send('An error occurred while processing your request.');
    }
});


const port = 8080;
app.listen(port, () => {
    console.log('Server running on port:', port);
});


