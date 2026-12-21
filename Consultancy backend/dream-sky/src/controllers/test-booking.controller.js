const testBookingService = require("../services/test-booking.service");
const { sendSuccess, sendCreated } = require("../utils/response.util");

const list = async (req, res, next) => {
    try {
        const result = await testBookingService.listTestBookings(req.query, req.user);
        sendSuccess(res, { data: result });
    } catch (err) {
        next(err);
    }
};

const create = async (req, res, next) => {
    try {
        const booking = await testBookingService.createTestBooking(req.body, req.user);
        sendCreated(res, { message: "Test booking created successfully.", data: booking });
    } catch (err) {
        next(err);
    }
};

const update = async (req, res, next) => {
    try {
        const booking = await testBookingService.updateTestBooking(req.params.id, req.body, req.user);
        sendSuccess(res, { message: "Test booking updated successfully.", data: booking });
    } catch (err) {
        next(err);
    }
};

const remove = async (req, res, next) => {
    try {
        const result = await testBookingService.deleteTestBooking(req.params.id, req.user);
        sendSuccess(res, { message: "Test booking deleted.", data: result });
    } catch (err) {
        next(err);
    }
};

module.exports = { list, create, update, remove };
