const quotationService = require("../services/quotation.service");
const { sendSuccess, sendCreated } = require("../utils/response.util");

const list = async (req, res, next) => {
    try {
        const result = await quotationService.listQuotations(req.query, req.user);
        sendSuccess(res, { data: result });
    } catch (err) {
        next(err);
    }
};

const getOne = async (req, res, next) => {
    try {
        const result = await quotationService.getQuotationById(req.params.id, req.user);
        sendSuccess(res, { data: result });
    } catch (err) {
        next(err);
    }
};

const create = async (req, res, next) => {
    try {
        const result = await quotationService.createQuotation(req.body, req.user);
        sendCreated(res, { message: "Quotation created successfully.", data: result });
    } catch (err) {
        next(err);
    }
};

const update = async (req, res, next) => {
    try {
        const result = await quotationService.updateQuotation(req.params.id, req.body, req.user);
        sendSuccess(res, { message: "Quotation updated successfully.", data: result });
    } catch (err) {
        next(err);
    }
};

const lock = async (req, res, next) => {
    try {
        const result = await quotationService.lockQuotation(req.params.id, req.user);
        sendSuccess(res, { message: "Quotation snapshot locked.", data: result });
    } catch (err) {
        next(err);
    }
};

const unlock = async (req, res, next) => {
    try {
        const result = await quotationService.unlockQuotation(req.params.id, req.user);
        sendSuccess(res, { message: "Quotation unlocked — live course fees synced.", data: result });
    } catch (err) {
        next(err);
    }
};

const remove = async (req, res, next) => {
    try {
        await quotationService.deleteQuotation(req.params.id, req.user);
        sendSuccess(res, { message: "Quotation deleted." });
    } catch (err) {
        next(err);
    }
};

module.exports = {
    list,
    getOne,
    create,
    update,
    lock,
    unlock,
    remove,
};
