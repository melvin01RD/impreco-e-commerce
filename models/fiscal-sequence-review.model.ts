import mongoose, {Schema,type InferSchemaType,type Model} from 'mongoose';
/** Comprobante inmutable de una intervención humana; sin contraseñas ni archivos P12. */
const schema = new Schema({
  environment:{type:String,enum:['testecf'],required:true,immutable:true},
  issuerTaxId:{type:String,required:true,immutable:true},
  type:{type:String,enum:['E31','E32','E33','E34'],required:true,immutable:true},
  rangeId:{type:Schema.Types.ObjectId,ref:'FiscalSequenceRange',required:true,immutable:true},
  event:{type:String,enum:['history_imported','range_activated','range_suspended'],required:true,immutable:true},
  actorId:{type:String,required:true,immutable:true,maxlength:120},
  authorizationSha256:{type:String,match:/^[a-f0-9]{64}$/,immutable:true},
  reconciliationSha256:{type:String,match:/^[a-f0-9]{64}$/,immutable:true},
  ownershipSha256:{type:String,match:/^[a-f0-9]{64}$/,immutable:true},
  nextNumber:{type:Number,min:1,immutable:true},
  importCount:{type:Number,min:0,immutable:true},
  reviewedAt:{type:Date,required:true,immutable:true},
},{strict:'throw'});
schema.index({environment:1,issuerTaxId:1,type:1,rangeId:1,reviewedAt:-1});
schema.index({rangeId:1,event:1},{unique:true,partialFilterExpression:{event:'range_activated'}});
schema.pre(['updateOne','updateMany','findOneAndUpdate','replaceOne','findOneAndReplace','deleteOne','deleteMany','findOneAndDelete'],function(){throw new Error('H1_REVIEW_APPEND_ONLY')});
schema.pre('bulkWrite',function(){throw new Error('H1_REVIEW_BULK_WRITE_FORBIDDEN')});
export type FiscalSequenceReviewRecord=InferSchemaType<typeof schema>;
export const FiscalSequenceReview:Model<FiscalSequenceReviewRecord>=mongoose.models.FiscalSequenceReview||mongoose.model('FiscalSequenceReview',schema);
